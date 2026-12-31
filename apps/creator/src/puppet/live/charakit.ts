// Charakuru 2 stores its adopted drawings as uncompressed entries. Take just
// the selected front image. No code, models or paths from the project are run.
import { storedEntries } from '@character-studio/puppet';

export async function charakitReference(file: Blob): Promise<File> {
  if (file.size > 256*1024*1024) throw Error('Choose a Charakuru project up to 256 MB.');
  const entries=storedEntries(new Uint8Array(await file.arrayBuffer()));
  const descriptor=entries.get('project.json');
  if (!descriptor || descriptor.length>4*1024*1024) throw Error('Missing Charakuru project.json.');
  const project=JSON.parse(new TextDecoder().decode(descriptor));
  if (project?.format!=='charakit' || project.version!==5 || !Array.isArray(project.assets)) {
    throw Error('Choose a Charakuru 2 project with a front reference.');
  }
  const front=project.threeViews?.views?.front?.path;
  const name=(typeof front==='string' && entries.has(front))?front:project.sourceImage;
  const item=project.assets.find((a:unknown) => a && typeof a==='object' && 'path' in a && a.path===name);
  const data=entries.get(name);
  if (typeof name!=='string' || !/^assets\/(source|three-view)\/[^/]+\.(png|jpg|jpeg|webp)$/i.test(name) ||
      !item || !data || data.length>12*1024*1024 || !['image/png','image/webp','image/jpeg'].includes(item.mime)) {
    throw Error('No usable Charakuru front view. Export a front PNG and choose that file.');
  }
  const bytes=new Uint8Array(data);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  if (hash!==item.sha256) throw Error('The front drawing does not match the Charakuru project.');
  return new File([bytes],'Charakuru front.'+item.mime.slice(6),{type:item.mime});
}
