import {
  type SharedComponent,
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
  readonly components:SharedComponent[];
  private readonly assets: AssetMetadata[] = [];
  private readonly byId = new Map<string, AssetMetadata[]>();

  constructor(manifest: unknown) {
    const parsed = AssetRegistryManifestSchema.safeParse(manifest);
    if (!parsed.success) {
      const details = parsed.error.issues
        .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
        .join('; ');
      throw new Error(`Invalid asset registry manifest: ${details}`);
    }

    this.libraryVersion = parsed.data.libraryVersion;
    this.components=parsed.data.assets.flatMap(a=>a.shared?[a.shared]:[]);
    const keys=new Set<string>();
    for(const c of this.components){
      if(keys.has(c.id+'@'+c.version))throw Error('Duplicate shared item '+c.id);
      keys.add(c.id+'@'+c.version);
    }
    for(const c of this.components)for(const id of [...c.requires,...c.excludes])
      if(!this.components.some(other=>other.id===id))throw Error('Unknown shared reference '+id);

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

      this.assets.push(sanitized);
      const list = this.byId.get(sanitized.id) ?? [];
      if(rawAsset.shared && (rawAsset.shared.id!==rawAsset.id || rawAsset.shared.version!==rawAsset.version ||rawAsset.shared.category!==rawAsset.category))throw Error('Shared payload identity mismatch '+rawAsset.id);
      list.push(sanitized);
      this.byId.set(sanitized.id, list);
    }
  }

  static async fromUrl(
    url = '/assets/registry.json',
    fetchImpl: typeof fetch = fetch,
  ): Promise<AssetRegistry> {
    const response = await fetchImpl(url);
    if (!response.ok) {
      throw new Error(`Failed to fetch asset registry (${response.status}): ${url}`);
    }
    const text = await response.text();
    if (text.length > SECURITY_LIMITS.maxJsonBytes) {
      throw new Error(`Asset registry exceeds max JSON size (${SECURITY_LIMITS.maxJsonBytes} bytes).`);
    }
    const json: unknown = JSON.parse(text);
    return new AssetRegistry(json);
  }

  getLibraryVersion(): string {
    return this.libraryVersion;
  }

  getAllAssets(): ReadonlyArray<AssetMetadata> {
    return this.assets;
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
    return this.listByCategory(category, gender).filter((a) => a.status === 'available');
  }

  getBodyAssetForPreset(gender: Gender, presetId: BodyPresetId): AssetMetadata | undefined {
    const bodies = this.listAvailableByCategory('body', gender);
    return (
      bodies.find((asset) => asset.compatibleBodyPresets.includes(presetId)) ??
      bodies[0]
    );
  }

  isCompatibleWithPreset(asset: AssetMetadata, presetId: BodyPresetId): boolean {
    if (asset.compatibleBodyPresets.length === 0) return true;
    return asset.compatibleBodyPresets.includes(presetId);
  }
}

export type { AssetRegistryManifest };
