import { afterEach, describe, expect, it } from 'vitest';
import { getAssetBaseUrl, resolveAssetUrl, setAssetBaseUrl } from '@character-studio/shared-types';
import { navigate, parseRoute } from '../../apps/creator/src/site/router';

describe('site routing', () => {
  it('maps hashes to the landing page or the studio', () => {
    expect(parseRoute('')).toBe('home');
    expect(parseRoute('#/')).toBe('home');
    expect(parseRoute('#/ai')).toBe('home');
    expect(parseRoute('#/studio')).toBe('studio');
    expect(parseRoute('#/studio/')).toBe('studio');
    expect(parseRoute('#/studio?panel=body')).toBe('studio');
    expect(parseRoute('#/studiox')).toBe('home');
    expect(parseRoute('#studio')).toBe('home');
  });

  it('navigates with hash changes only', () => {
    navigate('studio');
    expect(window.location.hash).toBe('#/studio');
    navigate('home', 'developers');
    expect(window.location.hash).toBe('#/developers');
    navigate('home');
    expect(window.location.hash).toBe('#/');
  });
});

describe('asset base URL (sub-path hosting such as GitHub Pages)', () => {
  afterEach(() => setAssetBaseUrl('/'));

  it('leaves URLs alone when the site is served from the root', () => {
    setAssetBaseUrl('/');
    expect(resolveAssetUrl('/assets/body.glb')).toBe('/assets/body.glb');
  });

  it('prefixes root-relative URLs with the base exactly once', () => {
    setAssetBaseUrl('/Morphora');
    expect(getAssetBaseUrl()).toBe('/Morphora/');
    expect(resolveAssetUrl('/assets/body.glb')).toBe('/Morphora/assets/body.glb');
    expect(resolveAssetUrl('/Morphora/assets/body.glb')).toBe('/Morphora/assets/body.glb');
  });

  it('does not touch relative, protocol-relative, data or absolute URLs', () => {
    setAssetBaseUrl('/Morphora/');
    expect(resolveAssetUrl('assets/body.glb')).toBe('assets/body.glb');
    expect(resolveAssetUrl('//cdn.example/x.glb')).toBe('//cdn.example/x.glb');
    expect(resolveAssetUrl('data:model/gltf-binary;base64,AA==')).toBe('data:model/gltf-binary;base64,AA==');
    expect(resolveAssetUrl('blob:http://localhost/abc')).toBe('blob:http://localhost/abc');
  });

  it('rejects bases that are not plain absolute paths', () => {
    for (const bad of ['https://evil.example/', 'Morphora/', '/a/../b/', '/a b/', 'javascript:alert(1)']) {
      expect(() => setAssetBaseUrl(bad), bad).toThrow(/Invalid asset base URL/);
    }
    expect(getAssetBaseUrl()).toBe('/');
  });
});
