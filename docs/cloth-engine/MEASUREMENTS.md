# Measurement methods

Lengths are stored in metres, areas in square metres, angles in degrees and ratios as unitless values. Use `display` for mm or cm. Confidence is a heuristic source rating. No calibrated millimetre uncertainty is available. An unavailable or ambiguous measurement has a null value.

## Planes and contours

Horizontal planes use mapped joint heights. The default waist is 30% from Spine toward Chest, the chest is halfway from Chest to UpperChest, and full hip is at Hips. These are repeatable estimates of anatomical levels. An authored centre overrides a default. Limb sections use each side's own bone axis. The armpit estimate brackets the transition from an isolated arm loop to the shoulder junction.

BVH pruning selects candidate triangles. A half-open sign convention assigns on-plane vertices consistently and ignores wholly coplanar faces. Segment endpoints use the positional grid. Degree-two components yield closed contours. Open chains and branches are retained separately. A unique loop must contain the requested centre. A projected neighbouring axis can disqualify a merged loop. Multiple loops in the plane are common. An unresolved loop is never bridged. The solver sums polygon edges, uses projected extrema for spans and computes area by the shoelace formula.

The 96-sided unit cylinder has theoretical perimeter error of about 0.018% relative to a circle. Surface tessellation and landmark placement add separate errors on character meshes. Width and depth are plane-local. Front, rear and side anchors are extreme contour points. Use torso anchors or the individual leg anchors for hems, with a caller-defined offset in metres.

## Paths and dimensions

A* uses indexed edge lengths with a Euclidean lower bound. It enforces region membership and never adds spatial shortcuts across disconnected components. The result can exceed the continuous geodesic or stop at an unwelded seam. Front and back lengths here run from chest to waist. Inseam runs from the thigh point nearest the crotch to the inner ankle, outseam from lateral hip to outer ankle. Rise uses the unique continuous sagittal chain below the waist. Foot widths are chords at 17% and 73% of the heel-to-toe Z range at one fifth of ankle height. Instep is the maximum Y of the isolated midfoot section.

Arm span measures the current pose's X extent. Shoulder width uses estimated outer caps. A proximal arm section is only a reference for an armhole. A tailored armhole needs separate design input. Palm girth uses a perpendicular slice 38% from wrist to estimated fingertip. A live elbow flexed beyond 30 degrees enables two constrained surface paths via the estimated outer elbow. The bent sleeve stays unavailable in rest profiles. The local curvature API uses signed normal offsets divided by squared edge length. The inspector heatmap shows neighbouring normal angle. Neither supplies principal directions or shell thickness. Fine face, finger, palm, toe, scapular and fold semantics require more authored evidence.
