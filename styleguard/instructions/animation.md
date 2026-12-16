# Animation

Inherit the [Morphora guide](../instructions.md).

## Construction

Preserve hierarchy, bind transforms, clip duration, root motion and authored playback rate. Keep pose corrections local to the worn part.

## Common failure

A pose can match at the endpoints yet collapse in the middle. Compare joint transforms and inspect the highest stretch and lowest area frames.

## Verification

Play the reference clips and separate scripted stress poses. Reimport the exported character and compare clip names, timing, root trajectory and limb lengths.
