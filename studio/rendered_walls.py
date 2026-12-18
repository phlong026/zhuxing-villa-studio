"""Find repeated masonry bands in shaded, axis-aligned architectural prints."""
from dataclasses import dataclass, field

import cv2
import numpy as np


@dataclass
class Strip:
    axis: int  # 0 horizontal, 1 vertical
    center: float
    start: float
    end: float
    thickness: float
    openings: list = field(default_factory=list)


def _samples(gray, chroma, *, wash=None):
    """Sweep across walls, averaging along them to suppress text and wood grain.

    A solid wall is one dark run. Outlined masonry has two ink valleys
    enclosing a comparatively flat fill, even on a darker background.
    """
    plane = cv2.blur(gray.T, (1, 13)).astype(np.int16)
    ink = (plane < 110) & (cv2.blur(chroma.T, (1, 11)) < 29)
    if wash:
        # Some shadow renders show the cut surface as unoutlined grey.
        lo, hi, saturation = wash
        ink = (plane > lo) & (plane < hi) & (cv2.blur(chroma.T, (1, 11)) < saturation)
    changes = np.diff(np.pad(ink.astype(np.int8), ((0, 0), (1, 1))), axis=1)
    along, left = np.where(changes == 1)
    _, right = np.where(changes == -1)
    solid = (along, left, right - 1)

    valley = (plane < 130) & (plane == cv2.erode(plane, np.ones((1, 5), np.uint8)))
    shoulder = np.maximum(np.roll(plane, 3, 1), np.roll(plane, -3, 1))
    valley &= shoulder > plane + 21
    valley[:, :3] = valley[:, -3:] = False
    x, y = np.where(valley & ~np.roll(valley, 1, 1))
    paired = x[1:] == x[:-1]
    outline = (x[:-1][paired], y[:-1][paired], y[1:][paired])

    for outlined, (idx, a, b) in enumerate((solid, outline)):
        ok = (b-a >= 5) & (b-a < 42)
        idx, a, b = idx[ok], a[ok], b[ok]
        mid = (a+b)//2
        fill = plane[idx, mid]
        uniform = ((fill < (240 if wash else 178)) & (np.abs(plane[idx,np.maximum(a+2,(a+mid)//2)]-fill) < 25)
                   & (np.abs(plane[idx,np.minimum(b-2,(b+mid+1)//2)]-fill) < 25))
        if outlined:
            # A narrow partition may be lit directly against one edge.
            uniform |= (b-a<=9) & (fill<178) & (np.abs(plane[idx,mid+1]-fill)<14)
        edge = np.maximum(plane[idx,a], plane[idx,b])
        if outlined:
            uniform &= (fill-edge > 20) & (chroma.T[idx,mid] < 36)
        strong = uniform.copy()
        if outlined:
            strong &= ((edge < fill*.69) & (chroma.T[idx,mid] < 21)
                       & (np.abs(plane[idx,a+3]-fill) < 16)
                       & (np.abs(plane[idx,b-3]-fill) < 16))
        # Use only the cleanest samples for the common width and tone.
        # Once established, include the shaded portions of those walls.
        yield np.array([idx, np.rint((a+b+1)/2), b-a+1, fill, strong])[:,uniform].astype(int)


def _style(scans, limit, size, *, wash=False):
    best = None
    for mode in ((0,) if wash else (0, 1)):
        votes = []
        for sweep in scans:
            _, _, width, color, strong = sweep[mode]
            hist = np.zeros((44, 256), np.float32)
            np.add.at(hist, (width, color), strong)
            votes.append(cv2.boxFilter(hist, -1, (45 if mode else 33, 5),
                                       normalize=False, borderType=cv2.BORDER_CONSTANT))
        # A row of steps or a dimension chain has support in just one axis.
        common = np.minimum(*votes)
        score = np.sqrt(votes[0]*votes[1]) * np.sqrt(np.arange(44)[:,None])
        score[common < size*.38] = 0
        score[:max(7, round(limit*.36))] = 0
        score[min(36, round(limit*1.25))+1:] = 0
        if not mode and not wash:
            # Plain grey washes without paired outlines also cover flooring.
            score[:, 70:] = 0
        w, c = np.unravel_index(score.argmax(),score.shape)
        if score[w,c] and (best is None or score[w,c] > best[0]):
            best = (score[w,c],mode,int(w),int(c))
    if not best:
        return None
    _, mode, w, c = best
    _, _, widths, tones, strong = np.hstack([s[mode] for s in scans])
    sel = (strong > 0) & (abs(widths-w) <= 2) & (abs(tones-c) <= 22)
    return mode, int(np.median(widths[sel])), int(np.median(tones[sel]))


def _runs(scan, axis, t, tone, paired):
    x,y,d,f,strong = scan
    ok = (abs(f-tone) <= (44 if paired and tone < 115 else 19)) & (d >= t*.4) & (d <= t*1.4)
    x,y,d,f,strong = scan[:,ok]
    counts = np.convolve(np.bincount(y, minlength=6),np.ones(5),"same")
    while counts.max() >= t:
        center = counts.argmax()
        here = np.flatnonzero(abs(y-center) <= max(3,t*.23))
        counts[abs(np.arange(len(counts))-center) <= max(4,t*.43)] = 0
        for ids in np.split(here, np.flatnonzero(np.diff(x[here]) > t*.8)+1):
            if len(ids) < .65*t:
                continue
            start, end = x[ids[0]], x[ids[-1]]+1
            if end-start < .86*t or len(ids) < .48*(end-start):
                continue
            thickness = np.median(d[ids])
            # Stray thin strokes within furniture seldom have consistent
            # borders or a run longer than several wall thicknesses.
            if strong[ids].mean() < .12 or (thickness < .7*t and end-start < 1.25*t):
                continue
            if paired and end-start < 5*t and (np.std(f[ids]) > 13 or
                    (abs(np.median(f[ids])-tone) > 16 and tone >= 115)):
                continue
            if paired and end-start < 1.7*t and strong[ids].mean() < .55:
                continue
            yield Strip(axis, int(np.median(y[ids])), int(start), int(end), int(thickness))


def _piers(gray, chroma, t, threshold=55):
    """Recover the arms of heavy columns in drawings with fine infill walls."""
    solid = ((gray<threshold)&(chroma<20)).astype(np.uint8)
    if solid.sum()<4*t*t:
        return []
    side = max(5, t//2*2+1)
    mask = cv2.morphologyEx(solid,cv2.MORPH_OPEN,np.ones((side,side),np.uint8))
    _, _, boxes, _ = cv2.connectedComponentsWithStats(mask)
    blocks = []
    for x,y,w,h,_ in boxes[1:].tolist():
        if min(w,h)<t or max(w,h)>8*t:
            continue
        piece = mask[y:y+h,x:x+w]
        for axis, ink in enumerate((piece,piece.T)):
            along, across = (y,x) if axis else (x,y)
            spine = np.flatnonzero(ink.mean(axis=1)>.78)
            if len(spine)>=t:
                blocks.append(Strip(axis,across+round((spine[0]+spine[-1]+1)/2),
                                    along,along+ink.shape[1],len(spine)))
    if not 6<=len(blocks)<=100:
        return []
    # Do not promote isolated squares, furniture feet or arrowheads.
    return [b for b in blocks if any(p.axis==b.axis and abs(p.center-b.center)<t
            and abs(p.start-b.start)>6*t for p in blocks)]


def _stair_tread(w, runs, t):
    if w.end-w.start>5*t:
        return False
    nearby = [v.center for v in runs if w.axis==v.axis and
              abs(v.start-w.start)<1.4*t and abs(v.end-w.end)<1.4*t and abs(v.center-w.center)<6*t]
    return len(set(nearby))>=4


def _short_jambs(scan, axis, runs, t, tone):
    """A thin partition can have only small piers left between openings."""
    x,y,d,f,strong = scan
    ok = (strong>0) & (abs(f-tone)<26) & (d>=.4*t) & (d<=.75*t)
    x,y,d = x[ok],y[ok],d[ok]
    result = []
    centers,counts = np.unique(y,return_counts=True)
    for center in centers[counts>=1.2*t]:
        ids = np.flatnonzero(abs(y-center)<=1)
        chunks = [u for u in np.split(ids,np.flatnonzero(np.diff(x[ids])>3)+1) if len(u)>=max(4, int(.4*t))]
        if len(chunks)<3:
            continue
        a,b = x[chunks[0][0]],x[chunks[-1][-1]]
        if b-a>14*t or any(w.axis==axis and abs(w.center-center)<t
                          and a<w.end and b>w.start for w in runs+result):
            continue
        bounds = [w.center for w in runs if w.axis!=axis and w.start-t<=center<=w.end+t]
        left = [v for v in bounds if abs(v-a)<t]
        right = [v for v in bounds if abs(v-b)<t]
        if not left or not right:
            continue
        doors = [(int(x[p[-1]])+1,int(x[q[0]]),"door") for p,q in zip(chunks,chunks[1:])]
        if all(1.7*t < end-start < 5.5*t for start,end,_ in doors):
            result.append(Strip(axis,int(center),max(left),min(right),int(np.median(d[ids])),doors))
    return result


def find_bands(gray, rgb, width):
    chroma = np.ptp(rgb, axis=2)
    # Ignore colour confined to a title block on a plain line drawing.
    cy,cx = (n//5 for n in gray.shape)
    middle = np.s_[cy:-cy,cx:-cx]
    colorful = (chroma[middle] > 15).mean() >= .035
    if not colorful and (gray[middle]<230).mean()<.35:
        return None
    scans = [list(_samples(gray,chroma)),list(_samples(gray.T,chroma.T))]
    expected = gray.shape[1]*240/(width or 12000)
    style = _style(scans, expected, max(gray.shape))
    if not style and colorful:
        # A printed wall cap can also be lighter than the floor. Compare
        # support along both axes before choosing a neutral fill.
        washes = [(103, 171, 9), (182, 235, 12)]
        scans = [[np.hstack([next(_samples(g, c, wash=w)) for w in washes])]
                 for g, c in ((gray, chroma), (gray.T, chroma.T))]
        style = _style(scans, expected, max(gray.shape), wash=True)
    if not style:
        return None
    mode, t, tone = style
    # Flat, dark vector fills retain clean ink boundaries. The original
    # mask preserves thin partitions and continuous stretches of masonry.
    if tone < 125 and np.bincount(gray[middle].ravel())[:240].max() > .09*gray[middle].size:
        return None
    if not colorful and not mode:
        return None
    runs = [w for axis,s in enumerate(scans) for w in _runs(s[mode],axis,t,tone,mode)]
    if not mode and tone > 100:
        # Suppress neutral furniture and labels without a long wall in
        # each direction. Their colours alone are weak evidence.
        if any(not any(w.axis==a and w.end-w.start>12*t for w in runs) for a in (0,1)):
            return None
    if mode:
        def distinct(w):
            # Two dimension marks can look like parallel outlines. Require
            # different material on at least one side of the wall.
            y,r = w.center,w.thickness//2
            plane = gray.T if w.axis else gray
            strip = plane[max(0,y-r-6):y+r+7,w.start:w.end]
            fill = np.median(plane[y-1:y+2,w.start:w.end])
            if abs(fill-tone) > (40 if tone<115 else 17) or (fill<tone-21 and w.thickness>t*1.1):
                return False
            contrast = max(abs(np.median(s)-fill) for s in (strip[:4],strip[-4:]))
            return contrast>8 or (abs(w.thickness-t)<.32*t and abs(fill-tone)<23)
        runs = [w for w in runs if distinct(w)]
        for axis,sweep in enumerate(scans):
            runs.extend(_short_jambs(sweep[mode],axis,runs,t,tone))
        blocks = _piers(gray,chroma,t,min(102,max(55,tone-28)))
        if len(blocks)>=6 and all(sum(v.axis==a for v in blocks)>=3 for a in (0,1)):
            # A thick pier and thinner wall can share an outside face.
            # Prefer the existing wall axis, otherwise use the repeated pier centres.
            t = max(t,min(round(t*2.4),int(np.median([b.thickness for b in blocks]))))
            for block in blocks:
                aligned = [w for w in runs+blocks if block.axis==w.axis and
                           abs(block.center-w.center)<=.65*t]
                longest = max(aligned,key=lambda w:w.end-w.start)
                if longest.end-longest.start>3*t:
                    block.center = longest.center
                else:
                    block.center = int(np.median([w.center for w in aligned]))
            runs.extend(blocks)
    if not mode and tone > 100:
        # A shaded edge on either side is excluded from the neutral core.
        t += 2
    if len(runs)>250:
        return None
    return [w for w in runs if not _stair_tread(w,runs,t)],t


def _tracks(plane, y, a, b, t):
    """Count parallel, persistent ink valleys, ignoring a single line or shadow."""
    pad = max(2, int((b-a)*.12))
    top = max(0,y-t)
    band = plane[top:y+t+1, a+pad:b-pad]
    if band.shape[1] < 4 or band.shape[0] < 6:
        return 0
    row = np.median(band, axis=1)
    low = np.minimum(row[:-4],row[4:])-row[2:-2] >= 14
    dips = np.flatnonzero(low & ~np.r_[False,low[:-1]])+2+top-y
    if not np.any(abs(dips) <= .38*t):
        return int(bool(np.any(abs(dips) <= .72*t)))
    return int(np.count_nonzero(abs(dips) <= .72*t))


def _thin_track(plane, y, a, b, t):
    """A compressed sliding track may be only one ink valley wide."""
    r = max(4, t//2)
    band = plane[max(0,y-r):y+r+1, a:b].astype(np.int16)
    if band.shape[0] != 2*r+1 or b-a < 3*t:
        return False
    # Both jambs and the centre must be joined, not just a dark patch.
    ink = band[r-r//2:r+r//2+1].min(axis=0)
    background = np.minimum(band[:2].mean(axis=0),band[-2:].mean(axis=0))
    profile = np.median(band,axis=1)
    # A stair stringer often has only a hairline stroke.
    if np.count_nonzero(profile < np.median(background)-17) < 3:
        return False
    return all(part.mean() > .60 for part in np.array_split(background-ink>22, 3))


def _leaf(plane, y, a, b, t, *, double=False):
    """A door leaf projects from a jamb, with contrast on both sides."""
    for m in (plane[:y][::-1], plane[y:]):
        leaves = 0
        jambs = 0
        for x in (a,b):
            depth = min(b-a,5*t)
            band = m[t//2+2:t//2+2+depth, max(0,x-t-4):x+t+5].astype(np.int16)
            if band.shape[1] < 10 or len(band)<.5*depth:
                continue
            contrast = np.minimum(band[:,:-8],band[:,8:])-band[:,4:-4]
            length = np.max((contrast>21).sum(axis=0))
            leaves += int(length > .45*depth)
            jambs += int(length > .1*depth)
        if double and jambs==2:
            # A four-leaf entry is sometimes drawn folded in the middle.
            center = (a+b)//2
            mid = m[t//2:t//2+depth,center-t:center+t].astype(np.int16)
            if mid.shape[1]>10:
                ink = np.minimum(mid[:,:-10],mid[:,10:])-mid[:,5:-5]
                if np.max((ink>35).sum(axis=0)) > .5*depth:
                    return True
        if leaves >= (2 if double else 1):
            return True
    return False


def _crop_wall(parts, gray, t):
    # A shared wall cut down its middle has only one ink edge in this unit.
    # Require both multiple masonry end points and a spanning edge near the crop.
    for axis,plane in enumerate((gray,gray.T)):
        for side in (0,1):
            limit = plane.shape[0]-1
            border = limit if side else 0
            ends = [w.center for w in parts if w.axis!=axis and
                    abs((w.end if side else w.start)-border)<t and w.end-w.start>=1.5*t]
            if len(ends)<3 or max(ends)-min(ends)<.32*plane.shape[1]:
                continue
            if any(w.axis==axis and abs(w.center-border)<1.5*t and w.end-w.start>4*t for w in parts):
                continue
            strip = (plane[::-1] if side else plane)[:t+3,min(ends):max(ends)].astype(np.int16)
            if ((strip[3:]-strip[:-3])>22).mean(axis=1).max()>.64:
                parts.append(Strip(axis,border,min(ends),max(ends),t))


def _meets(w, c, t):
    return w.axis!=c.axis and c.start-1.25*t <= w.center <= c.end+1.25*t


def _junctions(w, parts, t):
    return [c for c in parts if _meets(w,c,t) and _meets(c,w,t)]


def _snap(parts, t):
    for w in parts:
        lines = _junctions(w,parts,t)
        for attr in ("start","end"):
            x = getattr(w,attr)
            if lines:
                center = min((v.center for v in lines),key=lambda y:abs(y-x))
                if abs(center-x)<=1.25*t:
                    setattr(w,attr,center)


def _partial_window(plane, y, a, b, t):
    """A shaded pier may share the opening detector's gap with real glazing."""
    for start,stop,direction in ((a,b,1),(b-1,a-1,-1)):
        core = plane[y-2:y+3,start:stop:direction].astype(float)
        reference = plane[y-2:y+3,max(0,start-t):start] if direction==1 else plane[y-2:y+3,start+1:start+1+t]
        if not reference.size or not core.size:
            continue
        solid = np.abs(np.median(core,axis=0)-np.median(reference))<17
        onset = np.flatnonzero(np.convolve(solid.astype(int),np.ones(7),"valid")<3)
        if not len(onset) or onset[0]<2*t:
            continue
        split = start+direction*(int(onset[0])+3)
        l,r = (split,b) if direction==1 else (a,split+1)
        if r-l>=2*t and _tracks(plane,y,l,r,t)>=3:
            return l,r
    return None


def _join(parts, gray, t):
    """Merge masonry interrupted by piers, tracks and door leaves."""
    def facade(w,a,b):
        # An exterior break must have no parallel return glazing across
        # the gap. This keeps the sides of a projecting window separate.
        long = [p.center for p in parts if p.axis==w.axis and p.end-p.start>2*t
                and p.start<b and p.end>a]
        return not long or w.center<=min(long)+t or w.center>=max(long)-t

    def bay(w,a,b,plane):
        for leg in parts:
            if not _meets(w,leg,t) or abs(leg.center-a)>1.3*t:
                continue
            y = max((leg.start,leg.end),key=lambda n:abs(n-w.center))
            if t<abs(y-w.center)<6*t and any(c.axis==leg.axis and abs(c.center-b)<1.3*t
                    and min(abs(c.start-y),abs(c.end-y))<t for c in parts):
                if _tracks(plane,y,a,b,t)>=2 or any(v.axis==w.axis and abs(v.center-y)<t
                        and min(abs(v.start-a),abs(v.end-b))<1.4*t for v in parts):
                    return True
        return False

    joined = []
    for w in sorted(parts,key=lambda p:p.start):
        plane = gray.T if w.axis else gray
        prev = max((v for v in joined if v.axis==w.axis and abs(v.center-w.center)<.36*t),
                   key=lambda p:p.end,default=None)
        if prev:
            a,b,y = prev.end,w.start,prev.center
            gap = b-a
            kind = None
            join = gap<=1.75*t
            if not join and gap<=2.5*t:
                # A pier contiguous with two lighter wall ends can be wider
                # and slightly darker than both, with no open floor between.
                stone = plane[y-t//3:y+t//3+1,a:b]
                if stone.size and np.percentile(stone,90)<142:
                    join = True
            if 6*t < gap < 17*t and _tracks(plane,y,a,b,t) <= 1 and not bay(w,a,b,plane):
                # Short opposed jambs on a recessed entrance; never close
                # an empty central passage solely because it is symmetric.
                supports = [v for v in parts if _meets(w,v,t) and
                            min(abs(v.center-prev.start), abs(v.center-w.end)) < t]
                paired = _leaf(plane,y,a,b,t,double=True)
                recessed = (len(supports)>=2 and 1.5*t < min(a-prev.start,w.end-b)
                            and max(a-prev.start,w.end-b) < 5*t)
                if paired and (recessed or _tracks(plane,y,a,b,t)) and min(a-prev.start,w.end-b)>t:
                    kind = "sliding" if max(w.thickness,prev.thickness)<.8*t else "double"
                    prev.openings.append((a,b,kind))
                    prev.end = w.end
                    continue
            if gap>3*t and (w.end-b<1.7*t or a-prev.start<1.7*t) and not _tracks(plane,y,a,b,t):
                joined.append(w)
                continue
            if gap>3*t and max(w.end-b,a-prev.start)<3*t and not _tracks(plane,y,a,b,t):
                joined.append(w)
                continue
            if not join and gap<25*t and not bay(w,a,b,plane):
                band = plane[y-2:y+3,a:b]
                continuous = False
                nearby = plane[y-2:y+3, max(0,a-t):a]
                if nearby.size and gap < 14*t:
                    solid = np.abs(np.median(band.astype(float),axis=0)-np.median(nearby))<16
                    continuous = solid.mean()>.72
                tracks = _tracks(plane,y,a,b,t)
                pane = _partial_window(plane,y,a,b,t) if gap>5*t and tracks<2 else None
                if gap>9*t and tracks>=2:
                    # A cabinet in the middle of an open hall may look like
                    # two tracks. Glazing must reach the jambs too.
                    ends = (_tracks(plane,y,a,a+gap//4,t),_tracks(plane,y,b-gap//4,b,t))
                    if not any(ends):
                        tracks = 0
                if pane:
                    a,b = pane
                    kind = "window"
                elif continuous:
                    join = True
                elif tracks>=2:
                    kind = "window" if tracks>=3 or gap>7*t else "sliding"
                elif tracks and gap<14*t and min(w.thickness,prev.thickness)<.75*t and _thin_track(plane,y,a,b,t):
                    kind = "sliding"
                elif gap>7*t and min(_tracks(plane,y,l,r,t) for l,r in
                        [(a,a+gap//3),(b-gap//3,b)])>=3:
                    kind = "double"
                elif gap<6.5*t and _leaf(plane,y,a,b,t) and (
                        min(w.end-b,a-prev.start)>8*t or
                        any(_meets(w,c,t) and min(abs(c.center-a),abs(c.center-b))<1.2*t for c in parts)):
                    kind = "door"
                elif gap<=10*t and min(w.thickness,prev.thickness)<.7*t and (
                        min(w.end-b,a-prev.start)>3*t):
                    # A pocket door can be drawn fully retracted into its jambs.
                    kind = "sliding"
                elif (gap<13*t or (gap<16*t and a-prev.start>12*t and w.end-b>2*t)) and facade(w,a,b):
                    # A recessed entrance has two symmetric returns.
                    posts = [c for c in parts if _meets(prev,c,t) and
                             min(abs(c.center-prev.start),abs(c.center-w.end))<1.25*t]
                    if (len(posts)>=2 or (prev.openings and gap>6*t)) and (tracks or gap<6*t or _leaf(plane,y,a,b,t)):
                        kind = "double" if gap>5*t else "door"
            if join or kind:
                if kind:
                    prev.openings.append((a,b,kind))
                prev.end=max(prev.end,w.end)
                continue
        joined.append(w)
    return joined


def _finish(parts, gray, t):
    """Close a jamb onto a crossing wall; do not connect arbitrary free ends."""
    _snap(parts,t)
    for w in parts:
        if w.end-w.start < 1.6*t or any(a==w.start and b==w.end for a,b,_ in w.openings):
            continue
        plane = gray.T if w.axis else gray
        for name,side in (("start",-1),("end",1)):
            x = getattr(w,name)
            far = [c for c in parts if _meets(w,c,t) and 1.25*t<side*(c.center-x)<21*t
                   and c.end-c.start>3*t]
            if not far:
                continue
            c = min(far,key=lambda p:abs(x-p.center))
            a,b = sorted((x,c.center))
            # A row of small jambs ending on this corner does not close
            # the opening on the perpendicular axis.
            on_wall = any(abs(v.center-x)<.4*t and not (v.thickness<.75*t and len(v.openings)>1)
                          for v in _junctions(w,parts,t))
            tracks = _tracks(plane,w.center,a,b,t)
            if b-a >= 16*t and tracks < 3:
                continue
            if not _junctions(w,parts,t) and tracks<2:
                continue
            slider = (tracks == 1 and w.thickness < .75*t and _thin_track(plane,w.center,a,b,t))
            if on_wall and not slider and (tracks<3 or b-a<5*t) and not (
                    b-a<6*t and c.end-c.start>8*t and _leaf(plane,w.center,a,b,t)
                    and min(abs(w.center-c.start),abs(w.center-c.end))<t):
                continue
            if tracks>=2:
                kind = "window" if b-a>6*t else "sliding"
            elif slider or (tracks and 6*t<b-a<11*t and _leaf(plane,w.center,a,b,t)):
                kind = "sliding"
            elif b-a<6.6*t and (_leaf(plane,w.center,a,b,t) or (
                    not on_wall and w.thickness<t*.76 and b-a<5.5*t)):
                kind = "door"
            else:
                continue
            if any(v.axis==w.axis and abs(v.center-w.center)<.6*t and v.start<b and v.end>a
                   for v in parts):
                continue
            setattr(w,name,c.center)
            w.openings.append((a,b,kind))
    _snap(parts,t)


def _returns(parts, gray, t):
    # Two parallel walls may step sideways at an open door, leaving
    # no solid stub on the cross axis. Both free corners must be visible.
    for w in list(parts):
        if w.end-w.start<4*t or _junctions(w,parts,t)==[]:
            continue
        for v in list(parts):
            if v.axis!=w.axis or v.end-v.start<4*t or abs(w.end-v.start)>t:
                continue
            a,b=sorted((v.center,w.center))
            y=w.end
            if not 3*t<b-a<7*t or any(c.axis!=w.axis and abs(c.center-y)<1.4*t
                    and c.start<=b and c.end>=a for c in parts):
                continue
            if _leaf(gray if w.axis else gray.T,y,a,b,t):
                parts.append(Strip(1-w.axis,y,a,b,t,[(a,b,"door")]))
    # Glazing can be the entire span between projecting bays, without a solid stub.
    for axis,plane in enumerate((gray,gray.T)):
        posts = sorted((w for w in parts if w.axis!=axis), key=lambda p:p.center)
        for end in ("start","end"):
            for i,w in enumerate(posts):
                y = getattr(w,end)
                candidates = [p for p in posts[i+1:] if abs(getattr(p,end)-y)<t
                              and p.center-w.center>2*t and (p.end-p.start>=2*t or w.end-w.start<3*t)]
                if not candidates:
                    continue
                a,b = w.center,candidates[0].center
                if b-a>20*t or any(v.axis==axis and abs(v.center-y)<t and v.start<b-t and v.end>a+t
                                   for v in parts):
                    continue
                tracks = _tracks(plane,y,a,b,t)
                other = candidates[0]
                open_end = any(not any(abs(c.center-y)<=t for c in _junctions(v,parts,t))
                               for v in (w,other))
                if min(w.end-w.start,other.end-other.start)<2*t and not tracks:
                    continue
                kind = None
                if tracks>=2:
                    kind = "window"
                elif (open_end and 3*t<b-a<7*t and _leaf(plane,y,a,b,t)
                      and w.end-w.start>4*t and other.end-other.start>4*t):
                    kind = "door"
                if kind:
                    parts.append(Strip(axis,y,a,b,t,[(a,b,kind)]))
    _snap(parts,t)


def reconstruct(gray, rgb, width):
    result = find_bands(gray,rgb,width)
    if not result:
        return None
    parts,t = result
    # Reject overlapping parallel duplicates (e.g. a cabinet abutting a wall).
    parts = [w for w in parts if not any(w.axis==c.axis and .45*t<abs(w.center-c.center)<1.35*t
             and c.end-c.start>max(4*t,1.4*(w.end-w.start)) and
             min(w.end,c.end)-max(w.start,c.start)>.42*(w.end-w.start) for c in parts)]
    _crop_wall(parts,gray,t)
    parts = _join(parts,gray,t)
    # Resolve paired free jambs before individual extensions can pick
    # the wrong side of a right-angled doorway.
    _snap(parts,t)
    _returns(parts,gray,t)
    _finish(parts,gray,t)
    # A small part of a nearby dimension line can share the axis of an
    # interior partition. Trim only beyond a long, continuous outer wall.
    for w in parts:
        if w.end-w.start < 6*t:
            continue
        for attr,side in (("start",-1),("end",1)):
            x = getattr(w,attr)
            edges = [v.center for v in _junctions(w,parts,t) if
                     v.end-v.start>.53*gray.shape[1-v.axis] and
                     1.25*t<side*(x-v.center)<4*t]
            if edges:
                setattr(w,attr,min(edges,key=lambda p:abs(p-x)))
    keep=[]
    for w in parts:
        joints = _junctions(w,parts,t)
        span = w.end-w.start
        if (span>=2*t and joints) or (span>=t and len(joints)>=2) or span>=7*t:
            keep.append(w)
    if any(sum(w.axis==axis and w.end-w.start>6*t for w in keep)<2 for axis in (0,1)):
        return None
    bounds=[]
    tied = [w for w in keep if _junctions(w,keep,t)]
    if len(tied)<4:
        return None
    for axis,extent in enumerate((gray.shape[1],gray.shape[0])):
        edges=[v for w in tied if w.end-w.start>5*t for v in (
            (w.start,w.end) if w.axis==axis else (w.center-w.thickness/2,w.center+w.thickness/2))]
        if not edges or max(edges)-min(edges)<.3*extent:
            return None
        bounds.append((max(0,round(min(edges))),min(extent,round(max(edges)))))
    keep = [w for w in keep if w in tied or (
        bounds[1-w.axis][0]<=w.center<=bounds[1-w.axis][1]
        and bounds[w.axis][0]<=w.start<w.end<=bounds[w.axis][1])]
    for w in keep:
        clear=[]
        crosses=sorted(_junctions(w,keep,t),key=lambda p:p.center)
        for a,b,kind in sorted(w.openings):
            a,b=max(w.start,a),min(w.end,b)
            for c in crosses:
                if a<=c.center<=b:
                    if c.center-c.thickness//2-a>1.4*t:
                        clear.append((a,c.center-c.thickness//2,kind))
                    a=c.center+c.thickness//2
            if b-a>1.4*t:
                clear.append((a,b,kind))
        w.openings=clear
    return keep,(bounds[0][0],bounds[1][0],bounds[0][1],bounds[1][1]),t
