# Experimental cast

The existing Anime models gallery lazily loads a joint-based scene in the Creator canvas. Preview images are neutral renders of the procedural meshes. The body underneath the costume is an inferred, segmented preview with a training layer. It has no reviewed anatomical continuity, canonical weights, or garment fit. Layer controls switch joint batches, including skin in some costume sections. They are not independent wardrobe assets.

Recovered from Morphora 6022936, derived from [JayDev-27/anime-world at 15c0cca](https://github.com/JayDev-27/anime-world/tree/15c0cca602549169fe0061f8c452bb64d53d7d17/src) under the [MIT notice](source/LICENSE). Compared the source paths against 21f3e63. The code license does not establish rights to the franchise characters.

The typed adapter calls the neutral builders derived from leaf/cast/shinobi and story/ensemble. It deliberately excludes game effects and clips. The preview uses a Three.js shader. GLB uses standard vertex-colored materials and the edited pose as rest pose with one influence per vertex. These exports do not satisfy humanoid_v1. Keep them outside the publication registry.
