import { Grid } from '@react-three/drei';
import { useContext } from 'react';
import { Appearance } from './StudioTheme';

export function StudioGround({grid = true}: {grid?: boolean}) {
  const {light} = useContext(Appearance);
  return <>
    <mesh rotation={[-Math.PI/2,0,0]} position-y={-.002} receiveShadow>
      <circleGeometry args={[7,64]}/>
      <shadowMaterial color="#120c24" transparent opacity={light ? .28 : .66}/>
    </mesh>
    {grid && <Grid args={[12,12]} cellSize={.25} sectionSize={1}
      cellThickness={.55} sectionThickness={1}
      cellColor={light ? '#b3aaca' : '#504563'}
      sectionColor={light ? '#9083af' : '#786796'}
      fadeDistance={8} fadeStrength={1.5}/>}
  </>;
}
