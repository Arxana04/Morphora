const required = [
  'hips',
  'spine',
  'head',
  ...['left', 'right'].flatMap((side) =>
    ['UpperArm', 'LowerArm', 'Hand', 'UpperLeg', 'LowerLeg', 'Foot'].map((b) => side + b),
  ),
]
export function inspectVrm(json: any) {
  const current = json.extensions?.VRMC_vrm,
    legacy = json.extensions?.VRM,
    vrm = current ?? legacy
  const bones = vrm?.humanoid?.humanBones
  if (!vrm?.meta || !bones || !!current === !!legacy)
    throw Error('Expected one VRM extension with humanoid and metadata.')
  if (
    current &&
    (!['1.0', '1.0-beta'].includes(current.specVersion) ||
      !current.meta.name ||
      !Array.isArray(current.meta.authors) ||
      !current.meta.authors.length)
  )
    throw Error('Invalid VRM 1.x metadata or version.')
  if (legacy && (!Array.isArray(bones) || !legacy.meta.title || !legacy.meta.author))
    throw Error('Invalid legacy VRM metadata.')
  const mapping = legacy ? Object.fromEntries(bones.map((b: any) => [b.bone, b])) : bones
  const indices = Object.values<any>(mapping).map((b) => b.node)
  if (
    required.some((k) => !Object.hasOwn(mapping, k)) ||
    new Set(indices).size !== indices.length ||
    indices.some((n) => !Number.isInteger(n) || !json.nodes[n])
  )
    throw Error('Missing, repeated or invalid VRM human bone references.')
  return { spec: vrm.specVersion ?? 'legacy', mappedBones: indices.length }
}
