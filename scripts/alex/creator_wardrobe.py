"""Allow extra shoulder and sleeve room on the editor's Alex v2 rig."""
from glb import GLB, np, out, save


def smooth(x):
    t = np.clip(x, 0, 1)
    return t * t * (3 - 2 * t)


for name in ("academy_shirt", "charcoal", "trousers"):
    academy = name == "academy_shirt"
    garment = GLB(out / (name + (".glb" if academy else "_fit.glb")))
    if name != "trousers":
        positions = garment.a[0]
        x, y, z = positions.copy().T
        sleeve = smooth((abs(x) - .085) / .065) * smooth((y - 1.06) / .1)
        shoulder = smooth((y - 1.13) / .13)
        positions[:, 0] += np.sign(x) * sleeve * (
            .034 + .027 * shoulder if academy else .009
        )
        positions[:, 1] += sleeve * shoulder * (.017 if academy else .012)
        positions[:, 2] += z * sleeve * (.31 if academy else .18)
        if academy:
            # Clear the waistband where the checked hem overlaps the trousers.
            hem = smooth((1.005 - y) / .065)
            positions[:, 0] += x * hem * .10
            positions[:, 2] += z * hem * .18
    save(garment, out / "creator-dev" / (name + ".glb"))
