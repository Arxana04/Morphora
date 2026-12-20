import {
  resolveAssetUrl,
  AssetCategory,
  AssetMetadata,
  AssetRegistryManifest,
  AssetRegistryManifestSchema,
  BodyPresetId,
  Gender,
  isSafeAssetUrl,
  sanitizeDisplayText,
  SECURITY_LIMITS,
} from '@character-studio/shared-types';

export class AssetRegistry {
  private readonly libraryVersion: string;
  private readonly assets: AssetMetadata[] = [];
  private readonly byId = new Map<string, AssetMetadata[]>();
  private readonly shadowed: AssetMetadata[] = [];

  constructor(manifest: unknown) {
    const parsed = AssetRegistryManifestSchema.safeParse(manifest);
    if (!parsed.success) {
      const details = parsed.error.issues
        .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
        .join('; ');
      throw new Error(`Invalid asset registry manifest: ${details}`);
    }

    this.libraryVersion = parsed.data.libraryVersion;

    for (const rawAsset of parsed.data.assets) {
      if (!isSafeAssetUrl(rawAsset.modelUrl)) {
        throw new Error(
          `Asset "${rawAsset.id}" has unsafe or disallowed modelUrl: ${rawAsset.modelUrl}`,
        );
      }
      if (rawAsset.thumbnailUrl && !isSafeAssetUrl(rawAsset.thumbnailUrl)) {
        throw new Error(
          `Asset "${rawAsset.id}" has unsafe thumbnailUrl: ${rawAsset.thumbnailUrl}`,
        );
      }

      const sanitized: AssetMetadata = {
        ...rawAsset,
        name: sanitizeDisplayText(rawAsset.name),
        limitations: rawAsset.limitations.map(sanitizeDisplayText),
      };

      const list = this.byId.get(sanitized.id) ?? [];
      // Earlier entries override later ones with the same id@version (hosts
      // prepend local overrides). Drop shadowed copies so listings stay unique.
      if (list.some((existing) => existing.version === sanitized.version)) {
        this.shadowed.push(sanitized);
        continue;
      }
      this.assets.push(sanitized);
      list.push(sanitized);
      this.byId.set(sanitized.id, list);
    }
  }

  static async fromUrl(
    url = '/assets/registry.json',
    fetchImpl: typeof fetch = fetch,
  ): Promise<AssetRegistry> {
    const response = await fetchImpl(resolveAssetUrl(url));
    if (!response.ok) {
      throw new Error(`Failed to fetch asset registry (${response.status}): ${url}`);
    }
    const text = await response.text();
    if (text.length > SECURITY_LIMITS.maxJsonBytes) {
      throw new Error(`Asset registry exceeds max JSON size (${SECURITY_LIMITS.maxJsonBytes} bytes).`);
    }
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch (err) {
      throw new Error(
        `Malformed asset registry JSON at ${url}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    return new AssetRegistry(json);
  }

  getLibraryVersion(): string {
    return this.libraryVersion;
  }

  getAllAssets(): ReadonlyArray<AssetMetadata> {
    return this.assets;
  }

  /** Entries ignored because an earlier entry already declared the same id@version. */
  getShadowedAssets(): ReadonlyArray<AssetMetadata> {
    return this.shadowed;
  }

  getById(id: string, version?: string): AssetMetadata | undefined {
    const candidates = this.byId.get(id);
    if (!candidates || candidates.length === 0) return undefined;
    if (version) {
      return candidates.find((a) => a.version === version);
    }
    return candidates[0];
  }

  listByCategory(category: AssetCategory, gender?: Gender): AssetMetadata[] {
    return this.assets.filter((asset) => {
      if (asset.category !== category) return false;
      if (gender && !asset.gender.includes(gender)) return false;
      return true;
    });
  }

  listAvailableByCategory(category: AssetCategory, gender?: Gender): AssetMetadata[] {
    return this.listByCategory(category, gender).filter((asset) => {
      if (asset.status !== 'available') return false;
      // Standalone rigs without human presets are selected directly by ID.
      return category !== 'body' || !gender || asset.compatibleBodyPresets.length > 0;
    });
  }

  getBodyAssetForPreset(gender: Gender, presetId: BodyPresetId): AssetMetadata | undefined {
    const bodies = this.listAvailableByCategory('body', gender);
    return (
      bodies.find((asset) => asset.compatibleBodyPresets.includes(presetId)) ??
      bodies[0]
    );
  }

  assertCompatible(asset:AssetMetadata,body:AssetMetadata,preset:BodyPresetId):void {
    if(asset.rigVersion!==body.rigVersion || !this.isCompatibleWithPreset(asset,preset) ||
      (asset.compatibleBodies && !asset.compatibleBodies.includes(body.id+'@'+body.version)))
      throw Error('Incompatible asset '+asset.id+' for '+body.id+'@'+body.version+' on '+preset);
  }

  isCompatibleWithPreset(asset: AssetMetadata, presetId: BodyPresetId): boolean {
    if (asset.compatibleBodyPresets.length === 0) return true;
    return asset.compatibleBodyPresets.includes(presetId);
  }
}

export type { AssetRegistryManifest };
