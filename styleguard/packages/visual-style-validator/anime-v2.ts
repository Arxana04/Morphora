import profile from '../../standards/anime-v2.standard.json'

// V1 examples and scores have no standing in the illustrated profile.
export function reviewAnimeV2(angles: number[], clips: string[], frames: number[]) {
  if (angles.length !== profile.views.length || profile.views.some((v, i) => angles[i] !== v))
    throw new Error('Missing an inspection angle')
  if (
    !clips.length ||
    clips.some((c) => !c.trim()) ||
    !frames.length ||
    !frames.every((ms) => Number.isFinite(ms) && ms > 0)
  )
    throw new Error('Motion and browser evidence required')
  const sorted = frames.slice().sort((a, b) => a - b)
  return {
    profile: profile.id,
    version: profile.version,
    outcome: 'review_required',
    criteria: profile.review,
    angles,
    clips,
    calibration:
      profile.approved.length && profile.rejected.length ? 'pending' : 'missing_reviewed_examples',
    frameMs: {
      median: sorted[Math.floor(sorted.length * 0.5)],
      p95: sorted[Math.floor(sorted.length * 0.95)],
    },
  }
}
