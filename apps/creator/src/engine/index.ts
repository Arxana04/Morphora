// The page's one way to the engine. Nothing is fetched until something calls this.
import { loadEngine, type Engine } from '@character-studio/mo-engine';
import url from '@character-studio/mo-engine/mo-engine.wasm?url';

/** Never fails: a blocked or damaged module gives the TypeScript engine, which has the same results. */
export const getEngine = (): Promise<Engine> => loadEngine(url, (reason) => console.info('Using the TypeScript engine.', reason));
