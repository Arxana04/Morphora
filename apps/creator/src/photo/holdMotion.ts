import { useMotion } from '../runtime/alexMotion';

/**
 * Stops the motion until the returned function is called. A motion chosen meanwhile waits and starts then:
 * played at once it would move the head that is being measured, and keep the pose of a picture as its rest pose.
 */
export function holdMotion(): () => void {
  const { clip, playing, taps, seek } = useMotion.getState();
  let next = { clip, playing, taps, seek };
  const stop = () => useMotion.setState({ clip: '', playing: false, taps: 0, seek: null });
  stop();
  const ignore = useMotion.subscribe(({ clip, playing, taps, seek }) => {
    // Every choice names a clip, except Rest, which only goes back to the start.
    if (!clip && seek === null) return;
    next = { clip, playing, taps, seek };
    stop();
  });
  return () => {
    ignore();
    if (next.clip) useMotion.setState(next);
  };
}
