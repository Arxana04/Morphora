// Morphora MCP server: a dependency-free implementation of the Model Context
// Protocol (JSON-RPC 2.0 over newline-delimited stdio) exposing the studio as
// tools. Works with Claude Code, Codex, Antigravity and any MCP client.
import { validate, workspaceFile, decodeImage } from './boundaries.mjs';
import { readLiveFile } from './read-live-file.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createBridgeClient } from './bridge-client.mjs';
import { SHEET_TOOLS, sheetHandlers } from './sheet-tools.mjs';
import { TISSUE_COMMAND, TISSUE_TOOL } from './tissue-tool.mjs';

export const SERVER_INFO = { name: 'morphora', title: 'Morphora Character Studio', version: '1.0.0' };
export const SUPPORTED_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

export const SERVER_INSTRUCTIONS = `Morphora is a local 3D anime character studio. These tools drive the studio the user has open in their browser.

Typical loop: morphora_get_character → morphora_update_character → morphora_screenshot to check the result visually → refine. Use morphora_history for character undo and morphora_save for library saves. Drafts and sheet changes can persist separately. File inputs and GLB outputs must be inside the configured workspace.

Image → 3D (img2threejs): when the user wants an object from a photo added to their character, call morphora_get_reference_image (it returns the photo and saves it to a local path), build a self-contained GLB from it — for example with the img2threejs skill (https://github.com/img2threejs/img2threejs) or its img2glb plugin — then call morphora_import_model with the .glb path and a placement such as hand_r, back or ground. Compare morphora_screenshot with the reference and iterate.

Photo → character: morphora_character_from_image reads skin, hair, eyes, face and clothing from a picture of one person or drawn character and applies the closest settings in one undo step. The studio may download analysis models. The assistant receives tool results. Ask the user which body to use; never infer it. Then compare the photo with fullBody and face screenshots and refine with morphora_design_hair and morphora_update_character. Tell the user what was only estimated and which clothing has no exact match.

Description → character: when the user describes an original character and you can generate images, first settle its body, colors, hair, clothing and props in a short written sheet. Generate separate pictures of that one design on a plain light background: the face close up, the full body from the front, and the full body from the back, arms slightly away from the body, nothing cropped. Keep the sheet identical in every prompt. Save them as PNG and pass all paths together to morphora_character_from_image. Then compare every view with morphora_screenshot and fix hair, face, clothing and colors one group at a time. Build held or worn objects as separate GLB files and import them with a placement, rotation and offset. Model weapons and staffs upright (+Y towards the tip) and pass grip, so the hand closes around the handle. Finish with morphora_play_motion and check that nothing breaks while moving. Report what still differs.

Character sheets: for a new character, morphora_sheet_plan gives a fixed set of pictures and prompts. Draw each with your own image tool and hand it in with morphora_sheet_submit, or use morphora_generate_sheet when you have none. The user approves the master in the studio before the rest. Build only from approved sheets.

Hair: morphora_design_hair grows an editable hairstyle that fits the current head. Start from the closest style, adjust lengths, volume, fringe and colors, then add hand-placed locks for details a preset cannot give (a signature spike, a braid-like strand, an antenna). Check front, side and back screenshots.

Face: morphora_shape_face changes jaw, chin, cheeks, eyes, brows, nose, mouth, iris and brow colors, small marks, a closed eye and earrings. Every slider runs from -1 to 1 and 0 is the authored face. Set the few traits that make the character recognizable, then compare face and left screenshots.
Clothing: morphora_design_outfit tailors a top, bottom and shoes to the current body. Match the garment kinds, collar, closure and lengths to the reference first, then colors. Coats can hang open and swing wide, tops can carry a sash, and boots can reach the knee. Check front, side and back screenshots.

Motion: morphora_play_motion plays a built-in clip, a Kimodo .npz file, or generates motion from a sentence when text to motion is set up on this computer. Pass "at" to pose the character at one moment for a screenshot.

Pose and rig: morphora_pose moves every joint, finger and part of the face, keeps each inside its human range and can turn poses into an animation with keys. Start from a library pose, hand shape or expression, then correct single joints. Use check to measure that every movement works.

Limits: GLB ≤ 50 MB, ≤ 250k triangles, textures ≤ 4096 px, no external file references. Imported models are session props and are not stored in the saved character file.`;

const VIEWS = ['front', 'left', 'right', 'back', 'threeQuarterLeft', 'threeQuarterRight', 'top', 'face', 'upperBody', 'fullBody'];
const PLACEMENTS = ['ground', 'hand_r', 'hand_l', 'back', 'head_top', 'hips_l', 'hips_r'];
const IMAGE_TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_MODEL_BYTES = 50 * 1024 * 1024;

const triple = (description) => ({ type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description });
const ROTATION = triple('Degrees around X, Y, Z, for example to lay a sword along the hip.');
const OFFSET = triple('Meters from the attachment point along X, Y, Z, -1 to 1. Use it to separate several props on one hip.');
const GRIP = { type: 'number', minimum: 0, maximum: 1, description: 'In a hand only: the fist closes around the object at this point of its length, 0 at the bottom (-Y) and 1 at the tip. A sword is about 0.12, a staff 0.5. Long objects are held this way by default, pointing forward, and rotation turns them from there.' };

const numberMap = (description) => ({
  type: 'object',
  description,
  additionalProperties: { type: 'number' },
});

const HAIR_STYLES = ['spiky', 'tousled', 'layered', 'wolf', 'bob', 'hime', 'long', 'ponytail', 'twinTails', 'custom'];
const FACE_SETTINGS = {
  jawWidth: 'narrow to wide', chinLength: 'short to long', chinWidth: 'narrow with a flat end and straight jaw lines to broad', cheekWidth: 'slim to full', earSize: 'small and flat to large and standing out', neckWidth: 'slim to thick',
  eyeSize: 'small to large', eyeOpen: 'narrow to tall and round, keeping the iris', eyeSpacing: 'close to wide', eyeTilt: 'droopy to upturned', eyeHeight: 'low to high', lashWeight: 'light and short to heavy upper lash', irisSize: 'small to large, inside the same eye',
  browHeight: 'low to high', browAngle: 'worried to stern, straightening the brow', browThickness: 'thin to thick',
  noseLength: 'short to long', noseWidth: 'narrow to wide', mouthWidth: 'small to wide', mouthCurve: 'stern to smiling', lipFullness: 'thin to full',
};
const hexColor = { type: 'string', pattern: '^#[0-9A-Fa-f]{6}$' };

const unit = (description) => ({ type: 'number', minimum: 0, maximum: 1, description });
/** One designed piece: an object, or null to remove it. */
const piece = (kinds, properties) => ({
  type: ['object', 'null'],
  additionalProperties: false,
  properties: { kind: { type: 'string', enum: kinds }, color: hexColor, ...properties },
});
const optionalColor = (description) => ({ type: ['string', 'null'], pattern: hexColor.pattern, description });

const POSE_FIELDS = {
  reset: { type: 'boolean', description: 'Start from the resting stance.' },
  body: { type: 'string', enum: ['tPose', 'aPose', 'standing', 'hero', 'wave', 'guard', 'punch', 'crouch', 'sit'], description: 'Library pose for the whole body.' },
  hands: { type: 'object', additionalProperties: false, properties: Object.fromEntries(['left', 'right', 'both'].map((side) => [side, { type: 'string', enum: ['relaxed', 'open', 'fist', 'point', 'peace', 'thumbsUp', 'grip', 'claw'] }])) },
  expression: { type: 'string', enum: ['neutral', 'happy', 'angry', 'sad', 'relaxed', 'surprised', 'shout', 'smirk', 'blinkLeft', 'fearful', 'disgusted', 'gentleSmile', 'confidentSmile', 'mischievous', 'determined', 'annoyed', 'furious', 'embarrassed', 'flustered', 'pouting', 'worried', 'confused', 'shocked', 'terrified', 'crying', 'devastated', 'laughing', 'sleepy', 'exhausted', 'blink', 'blinkRight', 'talking', 'mouthOpening', 'scream', 'yawn', 'aa', 'ih', 'ou', 'ee', 'oh'] },
  joints: {
    type: 'object',
    description: 'Joint → { flex, side, twist } in degrees, or null to rest it. Middle: hips, spine, chest, upperChest, neck, head (flex bends forward, side leans left, twist turns left). With left or right in front: Shoulder, UpperArm (flex forward, side outward), LowerArm (flex bends), Hand, UpperLeg (flex forward), LowerLeg (flex bends), Foot, Toes, and Thumb, Index, Middle, Ring, Little with 0, 1 or 2 from base to tip (flex curls), for example leftIndex0.',
    additionalProperties: { type: ['object', 'null'], additionalProperties: false, properties: { flex: { type: 'number' }, side: { type: 'number' }, twist: { type: 'number' } } },
  },
  face: {
    type: 'object', description: 'Face control → amount, or null. 0 is rest.',
    additionalProperties: false,
    properties: Object.fromEntries(Object.entries({
      browRaiseLeft: '-1 to 1', browRaiseRight: '-1 to 1', browInnerUp: 'worry, 0 to 1', browFrown: '0 to 1', lookX: '-1 to 1, positive is their left', lookY: '-1 to 1, positive is up',
      eyeCloseLeft: '0 to 1', eyeCloseRight: '0 to 1', eyeWide: '0 to 1', eyeRelax: '0 to 1', eyeSquint: '0 to 1', noseSneer: '0 to 1', noseFlare: '0 to 1', cheekLift: '0 to 1', cheekPuff: '0 to 1', jawOpen: '0 to 1', jawSide: '-1 to 1, positive is their left',
      mouthOpen: '0 to 1', mouthSmileLeft: '-1 frown to 1 smile', mouthSmileRight: '-1 frown to 1 smile', mouthWide: '-1 to 1',
      browInnerLeft: '-1 to 1', browInnerRight: '-1 to 1', browOuterLeft: '-1 to 1', browOuterRight: '-1 to 1', eyeWideLeft: '0 to 1', eyeWideRight: '0 to 1', eyeSquintLeft: '0 to 1', eyeSquintRight: '0 to 1', cheekLiftLeft: '0 to 1', cheekLiftRight: '0 to 1', cheekPuffLeft: '0 to 1', cheekPuffRight: '0 to 1', noseSneerLeft: '0 to 1', noseSneerRight: '0 to 1', noseFlareLeft: '0 to 1', noseFlareRight: '0 to 1', cheekCompressLeft: '0 to 1', cheekCompressRight: '0 to 1', lipPress: '0 to 1', chinRaise: '0 to 1', chinCompress: '0 to 1',
      tongue: '0 to 1, needs an open mouth',
    }).map(([key, description]) => [key, { type: ['number', 'null'], description }])),
  },
  move: { type: ['array', 'null'], items: { type: 'number' }, minItems: 3, maxItems: 3, description: 'Moves the hips in meters: their left, up, forward.' },
  reach: { type: 'object', additionalProperties: false, description: 'Bends an arm or leg until the hand or foot is at a point, in meters: X is their left, Y is up from the floor, Z is forward.', properties: Object.fromEntries(['leftHand', 'rightHand', 'leftFoot', 'rightFoot'].map((limb) => [limb, triple('X, Y, Z.')])) },
  copySide: { type: 'string', enum: ['left', 'right'], description: 'Copies this side onto the other.' },
  mirror: { type: 'boolean', description: 'Swaps left and right.' },
};

export const TOOLS = [
  {
    name: 'morphora_capabilities',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true },
    title: 'Server capabilities',
    description: 'Return supported protocol versions, tool names and file size limits without contacting the studio. No inputs.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'morphora_status',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true },
    title: 'Studio status',
    description: 'Check whether the Morphora studio server is running and a browser tab is connected. Call this first if other tools fail.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'morphora_get_character',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true },
    title: 'Get character',
    description: 'Return the current character configuration (body preset, height, morphs 0..1, proportions, skin tone, equipped clothing), supported morphs, imported props and whether there are unsaved changes.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'morphora_list_assets',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true },
    title: 'List assets and options',
    description: 'List body presets, clothing asset ids per gender, morph and proportion ranges, skin tone swatches and camera views.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'morphora_update_character',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false, idempotentHint: false },
    title: 'Update character',
    description: 'Apply edits to the character in one undoable step. Body changes can reset dependent settings. Schema bounds are enforced before dispatch. Returns applied changes, warnings and a character summary.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        name: { type: 'string', maxLength: 64 },
        gender: { type: 'string', enum: ['male', 'female'] },
        preset: { type: 'string', description: 'Body preset id from morphora_list_assets, e.g. male_athletic.' },
        height: { type: 'number', minimum: 1.3, maximum: 2.2, description: 'Meters.' },
        skinTone: { type: 'string', pattern: '^#[0-9A-Fa-f]{6}$' },
        look: { type: 'string', enum: ['anime', 'realistic'], description: 'anime: cel shading with outlines (default). realistic: physically based skin, hair, eyes and cloth without outlines.' },
        morphs: numberMap('Body morph values 0..1 keyed by morph name (bodyMass, muscularity, shoulderWidth, chestWidth, waistWidth, hipWidth, neckThickness).'),
        proportions: numberMap('Skeletal multipliers 0.75..1.3 keyed by torsoProportion, armProportion, legProportion, neckProportion, handSize, footSize, and headSize 0.75..2.'),
        upperClothing: { type: ['string', 'null'], description: 'Asset id, or null for the default top.' },
        lowerClothing: { type: ['string', 'null'], description: 'Asset id, or null for the default shorts.' },
      },
    },
  },
  {
    name: 'morphora_history',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false, idempotentHint: false },
    title: 'Undo / redo',
    description: "Pass action undo or redo to move one edit through history. Returns done and the resulting character or a no-op message.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['action'],
      properties: { action: { type: 'string', enum: ['undo', 'redo'] } },
    },
  },
  {
    name: 'morphora_save',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false, idempotentHint: false },
    title: 'Save character',
    description: "Save or update the current character in the local library. No inputs. Returns record ID, name and update time.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'morphora_screenshot',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false, idempotentHint: false },
    title: 'Screenshot viewport',
    description: "Open the studio if needed, optionally change the camera to view, and return the viewport image and summary. The camera may remain changed.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: { view: { type: 'string', enum: VIEWS, description: 'left and right are the sides of the picture as you face the character: left shows their right side.' } },
    },
  },
  {
    name: 'morphora_set_reference_image',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false, idempotentHint: false },
    title: 'Set reference photo',
    description: "Replace studio references with the workspace image at path (PNG, JPEG or WebP up to 15 MiB). Returns display status, name and picture count.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['path'],
      properties: { path: { type: 'string', description: 'Absolute path to the image file.' } },
    },
  },
  {
    name: 'morphora_get_reference_image',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false, idempotentHint: false },
    title: 'Get reference photo',
    description: "With no inputs, return the current reference image and write a new private temporary copy. Returns its local path. Delete it when finished.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'morphora_character_from_image',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true, idempotentHint: false },
    title: 'Make a character from a picture',
    description:
      "Analyze current references or workspace path or paths (include a front face). May download MediaPipe models from Google. Multiple paths replace references even in analysis mode. By default updates the character. Returns estimates and fitting results when available. Use apply=false for analysis or scoreOnly for comparison.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        path: { type: 'string', description: 'Absolute path to a png, jpg or webp (15 MB or less). Default: the pictures already in the studio.' },
        paths: { type: 'array', minItems: 1, items: { type: 'string' }, description: 'Absolute paths to any number of pictures of the same character, in any order. Replaces the pictures in the studio. Use instead of path.' },
        facePath: { type: 'string', description: 'Optional close-up of the same face, looking at the camera. Face, eyes and hair are read from it, clothing and proportions from path.' },
        headBackPath: { type: 'string', description: 'Optional picture of the back of the same head. Shows a shaved nape and where the hair ends.' },
        bodyBackPath: { type: 'string', description: 'Optional picture of the whole figure from behind, down to the feet. The pose may differ from the front. Checks proportions a second time and shows a hanging hood.' },
        sidePath: { type: 'string', description: 'Optional picture of the whole figure straight from its left or right side, down to the feet. Measures how deep the torso and neck are, which no other view shows. Not a three-quarter view.' },
        scoreOnly: { type: 'boolean', description: 'Only compare the current character with the pictures and return scores per view. Supplied paths can still replace studio references.' },
        fitSeconds: { type: 'number', minimum: 0, maximum: 60, description: 'Time limit for comparing the character with the picture and refining it. Default 20 to 40, more with more pictures. 0 turns it off.' },
        rounds: { type: 'integer', minimum: 1, maximum: 3, description: 'Fit again from the last result, up to this many times, while rules are missed and it still gets closer. Each round takes one to two minutes, and a round that would not fit in the time of one call is not started. Default 1.' },
        body: { type: 'string', enum: ['male', 'female'], description: 'Body the user chose. Default: the current body. It is never guessed from the picture.' },
        apply: { type: 'boolean', description: 'false returns the analysis without changing the character. Default true.' },
      },
    },
  },
  {
    name: 'morphora_import_model',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false, idempotentHint: false },
    title: 'Import 3D model',
    description: "Upload a self-contained workspace GLB at path (up to 50 MiB) as a new scene prop. Returns the imported prop with its ID. Props are session-only.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['path'],
      properties: {
        path: { type: 'string', description: 'Absolute path to a .glb file.' },
        name: { type: 'string', maxLength: 80 },
        placement: { type: 'string', enum: PLACEMENTS, description: 'Where to put it. Default: ground.' },
        size: { type: 'number', minimum: 0.02, maximum: 3, description: 'Longest dimension in meters.' },
        rotation: ROTATION, offset: OFFSET, grip: GRIP,
      },
    },
  },
  {
    name: 'morphora_update_prop',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false, idempotentHint: false },
    title: 'Move, resize or remove a prop',
    description: "Supply prop id to adjust placement, grip, rotation, offset or size, or set remove to delete it. Returns updated prop or removed ID.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['id'],
      properties: {
        id: { type: 'string' },
        placement: { type: 'string', enum: PLACEMENTS },
        size: { type: 'number', minimum: 0.02, maximum: 3 },
        rotation: ROTATION, offset: OFFSET, grip: GRIP,
        remove: { type: 'boolean' },
      },
    },
  },
  {
    name: 'morphora_design_hair',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false, idempotentHint: false },
    title: 'Design hair',
    description:
      'Create or edit generated hair on the current character in one undoable step. Only the fields you pass change; "style" starts from that preset and keeps existing colors and locks. Numbers outside their range are clamped and reported for settings. Schema limits apply to locks. Ranges are in morphora_list_assets. Returns the design and warnings or removal status.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        style: { type: 'string', enum: HAIR_STYLES, description: '"custom" draws only the locks you list.' },
        fringe: { type: 'string', enum: ['none', 'spikes', 'swept', 'curtain', 'blunt', 'parted'] },
        baseColor: hexColor, tipColor: hexColor, accentColor: hexColor,
        undercutColor: optionalColor('Adds short, close-lying sides and nape in this color below the main hair. null removes them.'),
        settings: numberMap(
          'frontLength, sideLength, backLength (cm); volume, spike, variation, tieHeight, tipBlend, accentAmount, curlStart, shade (0..1); bulk (0..1, extra thickness of a tousled mass under short tufts), sideburns (0..1, down to the earlobe); part (-1..1); lockWidth, density (multipliers); ahoge (0..4 loose top strands); curlRadius, curlPitch (mm); seed (integer).',
        ),
        locks: {
          type: 'array',
          maxItems: 96,
          description:
            'Replaces all hand-placed locks. Points run root to tip in centimeters from the head joint at the base of the skull: +x is the character\'s left, +y up, +z forward. The crown is near y 19, the forehead near z 11, the ears near x ±8, y 6. The first point snaps to the scalp.',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['points'],
            properties: {
              name: { type: 'string', maxLength: 40 },
              points: { type: 'array', minItems: 2, maxItems: 16, items: { type: 'array', minItems: 3, maxItems: 3, items: { type: 'number' } } },
              width: { type: 'number', minimum: 0.2, maximum: 8, description: 'Full width in cm. Default 2.2.' },
              accent: { type: 'boolean', description: 'Use accentColor.' },
              mirror: { type: 'boolean', description: 'Add a copy on the other side.' },
            },
          },
        },
        remove: { type: 'boolean', description: 'Remove generated hair and restore the previous hairstyle.' },
      },
    },
  },
  {
    name: 'morphora_shape_face',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false, idempotentHint: false },
    title: 'Shape face',
    description:
      'Shape the face of the current Alex V2 or Anya V2 character in one undoable step. Only the settings you pass change. Values outside -1..1 are clamped and reported. Returns face design and warnings.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        settings: {
          type: 'object',
          additionalProperties: false,
          description: 'Each value runs from -1 to 1; 0 is the authored face.',
          properties: Object.fromEntries(Object.entries(FACE_SETTINGS).map(([key, description]) => [key, { type: 'number', description }])),
        },
        irisColor: { type: ['string', 'null'], pattern: '^#[0-9A-Fa-f]{6}$', description: 'Iris color. null restores the painted amber.' },
        browColor: { type: ['string', 'null'], pattern: '^#[0-9A-Fa-f]{6}$', description: 'Brow color. null restores the painted brows.' },
        marks: {
          type: ['array', 'null'], maxItems: 8,
          description: 'Replaces every painted mark. null or [] removes them. left and right are the character\'s own.',
          items: {
            type: 'object', additionalProperties: false, required: ['kind', 'side', 'color'],
            properties: {
              kind: { type: 'string', enum: ['underEye', 'scar', 'eyeScar', 'mole', 'nostrils'], description: 'scar is on the cheek. eyeScar runs from the brow to the cheek over the eye.' },
              side: { type: 'string', enum: ['left', 'right', 'both'] },
              color: { type: 'string', pattern: '^#[0-9A-Fa-f]{6}$' },
            },
          },
        },
        eyesClosed: { type: ['string', 'null'], enum: ['left', 'right', 'both', null], description: 'Keeps an eye shut, for example under a scar. null opens it.' },
        earrings: {
          type: ['object', 'null'], additionalProperties: false, required: ['side', 'color'], description: 'Hanging drops or round studs. null removes them.',
          properties: { side: { type: 'string', enum: ['left', 'right', 'both'] }, color: hexColor, count: { type: 'integer', minimum: 1, maximum: 3, description: 'Per ear.' }, style: { type: 'string', enum: ['drop', 'stud'] } },
        },
        reset: { type: 'boolean', description: 'Start again from the authored face before applying the other fields.' },
      },
    },
  },
  TISSUE_TOOL,
  {
    name: 'morphora_pose',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false, idempotentHint: false },
    title: 'Pose and animate',
    description:
      'Pose the current Alex V2 or Anya V2 character in one undoable step, or animate it with keys. Angles are degrees from standing straight with the arms hanging. Left and right share signs, so equal numbers are symmetrical. Values past a human range are clamped and reported. Fields apply in this order: reset, body, hands, expression, joints, face, move, reach, copySide, mirror. Returns pose results, a control list or check measurements.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        ...POSE_FIELDS,
        animation: {
          type: ['object', 'null'], additionalProperties: false, required: ['keys'],
          description: 'Plays and saves a hand-made animation. Each key builds on the one before it, so later keys only list what changes. null removes it and keeps the pose.',
          properties: {
            duration: { type: 'number', minimum: 0.1, maximum: 30, description: 'Seconds. 1.5 by default.' },
            loop: { type: 'boolean', description: 'true by default. Give the last key the same pose as the first for a smooth loop.' },
            keys: { type: 'array', minItems: 1, maxItems: 64, items: { type: 'object', additionalProperties: false, required: ['time'], properties: { time: { type: 'number', minimum: 0, description: 'Seconds from the start.' }, ...POSE_FIELDS } } },
          },
        },
        check: { type: 'boolean', description: 'Moves every joint, finger and face control to both ends of its range and measures that the skin follows. Takes a few seconds.' },
        list: { type: 'boolean', description: 'Returns every joint and face control with its directions and range.' },
      },
    },
  },
  {
    name: 'morphora_design_outfit',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false, idempotentHint: false },
    title: 'Design clothing',
    description:
      'Create or edit generated clothing fitted to the current character, in one undoable step. Only the pieces and fields you pass change. A new "kind" starts from its preset and keeps existing colors. A designed piece replaces the wardrobe item in that slot, on screen and in exports, until you remove it. Values outside 0..1 are rejected. Returns outfit design and any loading error.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        top: piece(['jacket', 'shirt', 'coat'], {
          accentColor: { ...hexColor, description: 'Fold highlights, edge trim, zip, and the layer under an open front.' },
          collar: { type: 'string', enum: ['none', 'crew', 'stand', 'high', 'cowl'], description: '"cowl" is a deep folded collar, like a lowered hood.' },
          collarHeight: unit('Low to tall.'),
          sleeve: unit('Sleeveless to wrist.'),
          length: unit('Hem from the waist to the upper thigh. For a coat: thigh to ankle.'),
          fit: unit('Slim to oversized.'),
          closure: { type: 'string', enum: ['hidden', 'buttons', 'zip', 'open', 'side', 'wrap'], description: '"side" fastens beside the chest with buttons. "wrap" shows a deep V to the waist and meets below it, like a robe.' },
          collarColor: optionalColor('Defaults to color. null resets it.'),
          cuffColor: optionalColor('Adds an inner cuff that shows past the sleeve. null removes it.'),
          buttonColor: optionalColor('Defaults to accentColor. null resets it.'),
          opening: unit('Open and wrap closures: narrow gap to a front that hangs wide open.'),
          underlayer: { type: ['string', 'null'], enum: ['shirt', 'none', null], description: 'Open and wrap closures: a plain shirt in accentColor (default) or "none" for bare skin.' },
          flare: unit('Coat only: straight fall to a hem that swings wide.'),
          sashColor: optionalColor('Adds a cloth sash around the waist with two hanging tails. null removes it.'),
          sashTail: { type: ['number', 'null'], minimum: 0, maximum: 1, description: 'With sashColor: one broad tail instead of two narrow ones, from hip length to below the knee.' },
          armband: { type: ['object', 'null'], additionalProperties: false, required: ['side', 'color'], properties: { side: { type: 'string', enum: ['left', 'right'] }, color: hexColor }, description: 'A cloth band tied around one upper arm (character side). null removes it.' },
        }),
        bottom: piece(['trousers', 'shorts', 'skirt'], {
          length: unit('Shortest cut of that kind to its longest. Trousers: calf to shoe.'),
          fit: unit('Slim to loose.'),
          flare: unit('Straight to wide at the hem.'),
          sockColor: optionalColor('Adds socks. Boots with a shaft hide calf socks, so raise sockHeight with them. null removes them.'),
          hemColor: optionalColor('Skirts only: a band of another color along the hem. null removes it.'),
          hemWidth: unit('With hemColor: 0 is a narrow trim, 1 is half of the skirt.'),
          sockHeight: unit('With sockColor: 0 ends at the calf, about 0.4 is over the knee, 1 is tights that end under the skirt.'),
        }),
        shoes: piece(['dress', 'boots', 'sneakers'], { soleColor: hexColor, height: unit('Boots only: shaft from the ankle to just below the knee. Long trousers tuck in.'), laces: { type: 'boolean', description: 'Boots only: false for a plain shaft.' } }),
        remove: { type: 'boolean', description: 'Remove all generated clothing and return to the wardrobe.' },
      },
    },
  },
  {
    name: 'morphora_play_motion',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false, idempotentHint: false },
    title: 'Play or generate motion',
    description:
      "Change playback or replace motion using one clip, workspace NPZ path or prompt. Prompts require local motion setup and may take minutes. Returns motion and playback settings. Motion can affect GLB exports.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        prompt: { type: 'string', minLength: 3, maxLength: 400, description: 'One sentence such as "A person bows, then draws a sword."' },
        seconds: { type: 'number', minimum: 1, maximum: 10, description: 'Length to generate. Default 5.' },
        seed: { type: 'integer', minimum: 0, maximum: 99999, description: 'Another number gives another take.' },
        path: { type: 'string', description: 'Absolute path to a .npz motion.' },
        clip: { type: 'string', enum: ['Rest', 'Idle', 'Walk_Forward', 'Run_Forward', 'Sprint_Forward', 'Jump'] },
        inPlace: { type: 'boolean', description: 'Keep the character on the spot. Default true.' },
        loop: { type: 'boolean', description: 'Blend the end into the start.' },
        at: { type: 'number', minimum: 0, maximum: 1, description: 'Pause at this fraction of the motion.' },
      },
    },
  },
  {
    name: 'morphora_export_character',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false, idempotentHint: false },
    title: 'Export character',
    description: "Supply format json for inline project JSON or glb to write a rigged model to an absolute workspace outputPath. Only overwrite=true permits replacement. Returns path, size and any omissions for GLB.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['format'],
      properties: {
        format: { type: 'string', enum: ['json', 'glb'] },
        outputPath: { type: 'string', description: 'Absolute .glb path (required for glb).' },
        overwrite: { type: 'boolean', description: 'Allow replacing an existing file.' },
      },
    },
  },
  ...SHEET_TOOLS,
];

const text = (value) => ({ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value ?? null, null, 2) });

function readLocalFile(filePath, allowedExtensions, maxBytes, label) {
  if (typeof filePath !== 'string' || !path.isAbsolute(filePath)) {
    throw new Error(`${label} path must be absolute.`);
  }
  const ext = path.extname(filePath).toLowerCase();
  if (!allowedExtensions.includes(ext)) {
    throw new Error(`${label} must be one of: ${allowedExtensions.join(', ')}.`);
  }
  return { data: readLiveFile(filePath, maxBytes), ext };
}

/** Identifies a file by its leading bytes, so a renamed file is caught before upload. */
export function sniffType(data) {
  const b = data;
  if (b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (b.length >= 12 && b.readUInt32LE(0) === 0x46546c67) return 'model/gltf-binary';
  if (b.length >= 22 && b.readUInt32LE(0) === 0x04034b50) return 'application/x-npz';
  return null;
}

export function createToolHandlers({ client = createBridgeClient(), tmpDir = os.tmpdir(), workspace = process.env.MORPHORA_WORKSPACE ?? process.cwd(), signal } = {}) {
  const resolveFile = file => {
    if (typeof file !== 'string' || !path.isAbsolute(file)) throw Error('File path must be absolute.');
    return workspaceFile(workspace, file);
  };
  const uploadImage = async (file, generated = false) => {
    if (!generated) file = resolveFile(file);
    const { data } = readLocalFile(file, Object.keys(IMAGE_TYPES), MAX_IMAGE_BYTES, 'Reference image');
    const type = sniffType(data);
    if (!type?.startsWith('image/')) throw new Error(`${file} is not a PNG, JPEG or WebP image.`);
    const name = path.basename(file).replaceAll('%', '%25');
    return { blobId: await client.upload(data, type, name), name };
  };
  return {
    ...sheetHandlers({ client, uploadImage, text, tmpDir, signal }),
    async morphora_capabilities() {
      return [text({ protocols: SUPPORTED_PROTOCOL_VERSIONS, tools: TOOLS.map(tool => tool.name),
        imageBytes: MAX_IMAGE_BYTES, modelBytes: MAX_MODEL_BYTES })];
    },
    async morphora_status() {
      const health = await client.health();
      return [
        text(
          health.browserConnected
            ? `Studio running at ${health.url} and a browser tab is connected. Ready.`
            : `Studio server is running at ${health.url}, but no browser tab is connected. Ask the user to open it.`,
        ),
      ];
    },
    async morphora_get_character() {
      return [text(await client.command('get_state'))];
    },
    async morphora_list_assets() {
      return [text(await client.command('list_assets'))];
    },
    async morphora_update_character(args) {
      return [text(await client.command('update_character', args))];
    },
    async morphora_history(args) {
      return [text(await client.command('history', { action: args.action }))];
    },
    async morphora_save() {
      return [text(await client.command('save'))];
    },
    async morphora_screenshot(args) {
      const result = await client.command('screenshot', { view: args.view });
      const image = decodeImage(result.dataUrl, MAX_MODEL_BYTES);
      return [{ type: 'image', data: image.data, mimeType: image.mimeType }, text(result.summary ?? 'Viewport screenshot.')];
    },
    async morphora_set_reference_image(args) {
      return [text(await client.command('set_reference_image', await uploadImage(args.path)))];
    },
    async morphora_character_from_image({ path: file, paths, facePath, headBackPath, bodyBackPath, sidePath, ...rest }) {
      if (paths && file !== undefined) throw new Error('Pass either path or paths, not both.');
      // One at a time: the bridge only holds a few files.
      for (const [i, item] of (paths ?? []).entries()) await client.command('set_reference_image', { ...(await uploadImage(item)), add: i > 0 });
      const image = file === undefined ? {} : await uploadImage(file);
      const views = {};
      for (const [key, view] of Object.entries({ faceBlobId: facePath, headBackBlobId: headBackPath, bodyBackBlobId: bodyBackPath, sideBlobId: sidePath })) {
        if (view !== undefined) views[key] = (await uploadImage(view)).blobId;
      }
      return [text(await client.command('character_from_image', { ...rest, ...image, ...views }))];
    },
    async morphora_get_reference_image() {
      const result = await client.command('get_reference_image');
      const image = decodeImage(result.dataUrl);
      const ext = Object.entries(IMAGE_TYPES).find(([, type]) => type === image.mimeType)?.[0] ?? '.png';
      // A fresh private (0700) folder per call: no predictable shared temp path to pre-plant.
      const dir = fs.mkdtempSync(path.join(tmpDir, 'morphora-'));
      const file = path.join(dir, `reference${ext}`);
      fs.writeFileSync(file, Buffer.from(image.data, 'base64'), { mode: 0o600, flag: 'wx' });
      return [
        { type: 'image', data: image.data, mimeType: image.mimeType },
        text(`Reference "${result.name}" saved to ${file}`),
      ];
    },
    async morphora_import_model(args) {
      const { data } = readLocalFile(resolveFile(args.path), ['.glb'], MAX_MODEL_BYTES, 'Model');
      if (sniffType(data) !== 'model/gltf-binary') {
        throw new Error(`${args.path} is not a binary glTF file. Export a self-contained .glb (not .gltf).`);
      }
      const name = (args.name ?? path.basename(args.path, '.glb')).slice(0, 80).replaceAll('%', '%25');
      const blobId = await client.upload(data, 'model/gltf-binary', name);
      return [text(await client.command('import_model', { blobId, name, placement: args.placement, size: args.size, rotation: args.rotation, offset: args.offset, grip: args.grip }))];
    },
    async morphora_update_prop(args) {
      return [text(await client.command('update_prop', args))];
    },
    async morphora_design_hair(args) {
      return [text(await client.command('design_hair', args))];
    },
    async morphora_shape_face(args) {
      return [text(await client.command('shape_face', args))];
    },
    async morphora_tissue_motion(args) {
      return [text(await client.command(TISSUE_COMMAND, args))];
    },
    async morphora_pose(args) {
      return [text(await client.command('pose', args))];
    },
    async morphora_design_outfit(args) {
      return [text(await client.command('design_outfit', args))];
    },
    async morphora_play_motion(args) {
      const { path: file, ...rest } = args;
      if ([file, args.prompt, args.clip].filter((v) => v !== undefined).length > 1) throw new Error('Pass only one of prompt, path or clip.');
      if (file === undefined) return [text(await client.command('play_motion', rest))];
      const { data } = readLocalFile(resolveFile(file), ['.npz'], MAX_MODEL_BYTES, 'Motion');
      if (sniffType(data) !== 'application/x-npz') throw new Error(`${file} is not a .npz motion file.`);
      const name = path.basename(file, '.npz').slice(0, 80).replaceAll('%', '%25');
      const blobId = await client.upload(data, 'application/x-npz', name);
      return [text(await client.command('play_motion', { ...rest, blobId, name }))];
    },
    async morphora_export_character(args) {
      if (args.format === 'json') {
        const result = await client.command('export_character', { format: 'json' });
        return [text(result.json)];
      }
      const out = args.outputPath;
      if (typeof out !== 'string' || !path.isAbsolute(out) || path.extname(out).toLowerCase() !== '.glb') {
        throw new Error('outputPath must be an absolute path ending in .glb.');
      }
      resolveFile(out);
      const result = await client.command('export_character', { format: 'glb' });
      const encoded = typeof result.base64 === 'string' ? result.base64 : '';
      if (encoded.length > 4 * Math.ceil(MAX_MODEL_BYTES / 3)) throw Error('GLB exceeds 50 MiB.');
      const bytes = Buffer.from(encoded, 'base64');
      // Validate binary glTF 2.0 header, size bounds, JSON chunk and optional BIN chunk before writing.
      if (
        bytes.length < 28 ||
        bytes.length > MAX_MODEL_BYTES ||
        bytes.readUInt32LE(0) !== 0x46546c67 ||
        bytes.readUInt32LE(4) !== 2 ||
        bytes.readUInt32LE(8) !== bytes.length ||
        bytes.readUInt32LE(16) !== 0x4e4f534a
      ) {
        throw new Error('The studio returned an invalid GLB.');
      }
      const jsonLen = bytes.readUInt32LE(12);
      const binStart = 20 + jsonLen;
      if (jsonLen % 4 !== 0 || binStart > bytes.length) {
        throw new Error('The studio returned a malformed GLB JSON chunk.');
      }
      let gltf;
      try {
        gltf = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(20, binStart)));
      } catch {
        throw new Error('The studio returned invalid GLB JSON metadata.');
      }
      if (gltf?.asset?.version !== '2.0') {
        throw new Error('The studio returned an unsupported glTF asset version.');
      }
      if (binStart < bytes.length) {
        if (
          binStart + 8 > bytes.length ||
          bytes.readUInt32LE(binStart + 4) !== 0x004e4942 ||
          binStart + 8 + bytes.readUInt32LE(binStart) !== bytes.length
        ) {
          throw new Error('The studio returned a malformed GLB binary chunk.');
        }
      }
      // One open decides everything: O_EXCL refuses an existing file unless overwrite is set,
      // and O_NOFOLLOW refuses a symlink planted at the destination.
      const { O_WRONLY, O_CREAT, O_NONBLOCK, O_EXCL, O_NOFOLLOW = 0 } = fs.constants;
      let fd;
      try {
        fd = fs.openSync(resolveFile(out), O_WRONLY | O_CREAT | O_NOFOLLOW | O_NONBLOCK | (args.overwrite ? 0 : O_EXCL), 0o600);
      } catch (error) {
        if (error?.code === 'EEXIST') throw new Error(`${out} exists. Pass overwrite: true to replace it.`);
        if (error?.code === 'ENOENT') throw new Error(`Folder does not exist: ${path.dirname(out)}`);
        if (error?.code === 'ELOOP') throw new Error(`${out} is a symbolic link; refusing to write through it.`);
        throw error;
      }
      try {
        const stat = fs.fstatSync(fd);
        if (!stat.isFile() || stat.nlink !== 1) throw Error('Unsafe export destination.');
        fs.ftruncateSync(fd);
        fs.writeFileSync(fd, bytes);
      } finally {
        fs.closeSync(fd);
      }
      const notes = Array.isArray(result.notes) && result.notes.length ? `\nNot in the file:\n- ${result.notes.join('\n- ')}` : '';
      return [text(`Wrote ${bytes.length.toLocaleString()} bytes to ${out}${notes}`)];
    },
  };
}

/**
 * Transport-agnostic JSON-RPC message handler. Returns the response object, or
 * null for notifications.
 */
export function createMcpServer({ handlers = createToolHandlers(), onConnected, tools = TOOLS, info = SERVER_INFO, instructions = SERVER_INSTRUCTIONS } = {}) {
  const registry = new Map();
  for (const tool of tools) {
    if (registry.has(tool.name) || !Object.hasOwn(handlers, tool.name) || typeof handlers[tool.name] !== 'function')
      throw Error('Missing or duplicate MCP handler: ' + tool.name);
    for (const key of ['readOnlyHint', 'destructiveHint', 'openWorldHint', 'idempotentHint'])
      if (typeof tool.annotations?.[key] !== 'boolean') throw Error('Missing ' + key + ' on ' + tool.name);
    registry.set(tool.name, { schema: tool.inputSchema, handler: handlers[tool.name] });
  }
  let connected = false;
  let initialized = false;

  async function handleMessage(message) {
    const isRequest = message && typeof message === 'object' && 'id' in message && message.id !== null;
    const reply = (result) => (isRequest ? { jsonrpc: '2.0', id: message.id, result } : null);
    const fail = (code, msg) => (isRequest ? { jsonrpc: '2.0', id: message.id, error: { code, message: msg } } : null);

    if (!message || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
      return { jsonrpc: '2.0', id: message?.id ?? null, error: { code: -32600, message: 'Invalid Request' } };
    }

    if (isRequest && !['string', 'number'].includes(typeof message.id)) return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid id' } };
    if (!isRequest && !message.method.startsWith('notifications/')) return null;
    switch (message.method) {
      case 'initialize': {
        const requested = message.params?.protocolVersion;
        initialized = true;
        return reply({
          protocolVersion: SUPPORTED_PROTOCOL_VERSIONS.includes(requested) ? requested : SUPPORTED_PROTOCOL_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: info,
          instructions,
        });
      }
      case 'notifications/initialized':
        if (initialized && !connected) {
          connected = true;
          onConnected?.();
        }
        return null;
      case 'notifications/cancelled':
        return null;
      case 'ping':
        return reply({});
      case 'tools/list':
        return reply({ tools });
      case 'tools/call': {
        if (!initialized) return fail(-32002, 'Server not initialized');
        const name = message.params?.name;
        const entry = registry.get(name);
        if (!entry) return fail(-32602, 'Unknown tool');
        try {
          const { arguments: args = {} } = message.params;
          validate(entry.schema, args);
          const content = await entry.handler(args);
          return reply({ content, isError: false });
        } catch (error) {
          return reply({ content: [text(error?.code ? 'Local operation failed. Check workspace and file permissions.' : error instanceof Error ? error.message : 'Tool failed.')], isError: true });
        }
      }
      default:
        return fail(-32601, `Method not found: ${message.method}`);
    }
  }

  return { handleMessage };
}

/** Runs the server over stdio. Logs go to stderr; stdout carries only protocol messages. */
export function runStdioServer({ input = process.stdin, output = process.stdout, server } = {}) {
  if (!server) {
    const session = new AbortController();
    const client = createBridgeClient({ signal: session.signal });
    const stop = () => session.abort();
    if (input === process.stdin) {
      const shutdown = () => { stop(); input.destroy(); };
      process.once('SIGTERM', shutdown);
      process.once('SIGINT', shutdown);
      output.once('error', shutdown);
    }
    input.once('end', stop);
    input.once('close', stop);
    server = createMcpServer({
      handlers: createToolHandlers({ client, signal: session.signal }),
      onConnected: () => void client.maintainSession(session.signal),
    });
  }
  const maxLine = 2 * 1024 * 1024;
  let discarding = false;
  let buffer = '';
  const write = (message) => output.write(JSON.stringify(message) + '\n');
  input.setEncoding('utf8');
  input.on('data', (chunk) => {
    buffer += chunk;
    let newline;
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = discarding || newline > maxLine ? '' : buffer.slice(0, newline).trim();
      if (discarding || newline > maxLine) write({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Request too large' } });
      discarding = false;
      buffer = buffer.slice(newline + 1);
      if (!line) continue;
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
        continue;
      }
      const messages = Array.isArray(message) ? message : [message];
      for (const entry of messages) {
        server.handleMessage(entry).then((response) => {
          if (response) write(response);
        });
      }
    }
    if (buffer.length > maxLine) { discarding = true; buffer = ''; }
  });
}
