import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { createHash } from "node:crypto";
const dir = "review/anime/naruto/v2";
for (const [stage, asset] of [
  ["before", "review/studio-cast/Naruto.glb"],
  ["after", dir + "/Naruto.glb"],
]) {
  test("Naruto review " + stage, async ({ page }) => {
    const output = dir + "/evidence/" + stage;
    fs.mkdirSync(output, { recursive: true });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error" && /shader|WebGL/i.test(m.text()))
        errors.push(m.text());
    });
    await page.route("**/candidate.glb", (r) => r.fulfill({ path: asset }));
    await page.route("**/inspection.html", (r) =>
      r.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
    );
    await page.goto("http://localhost:5173/inspection.html");
    await page.exposeFunction("save", (name, data) =>
      fs.writeFileSync(
        output + "/" + name + ".png",
        Buffer.from(data.split(",")[1], "base64"),
      ),
    );
    const report = await page.evaluate(async (candidate) => {
      const code = await (
        await fetch("/src/animeModels/CastPreview.tsx")
      ).text();
      const path = (name) =>
        code
          .split('"')
          .find((s) => s.startsWith("/node_modules/") && s.includes(name));
      const T = await import(path("three.js")),
        { GLTFLoader } = await import(path("GLTFLoader"));
      const { scene: root } = await new GLTFLoader().loadAsync(
        "/candidate.glb",
      );
      const scene = new T.Scene(),
        renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
      scene.add(root, new T.HemisphereLight(0xffffff, 0xffe4db, 1.65));
      const light = new T.DirectionalLight(0xfff6ed, 2.05);
      scene.add(light);
      const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 10);
      const meshes = [];
      root.traverse((m) => {
        if (m.isMesh) meshes.push(m);
      });
      if (meshes.length !== 11) throw Error("Expected 11 meshes");
      const { ninjaIdle, idles } = await import("/src/aniguard/idle.ts");
      const { checkClip } = await import("/src/aniguard/motion.ts");
      const { clonePreviewClips } = await import("/src/runtime/alexMotion.ts");
      const { ninjaSprint, ninjaJump } = await import("/src/aniguard/ninja.ts");
      const clips = idles.map((id) => ninjaIdle(root, id)),
        report = {};
      try {
        const library = await clonePreviewClips();
        clips.push(ninjaSprint(library, root), ninjaJump(library, root));
        await import("/@react-refresh").then(({ default: refresh }) => {
          refresh.injectIntoGlobalHook(window);
          window.$RefreshReg$ = () => {};
          window.$RefreshSig$ = () => (type) => type;
          window.__vite_plugin_react_preamble_installed__ = true;
        });
        const { fitMotion } = await import("/src/animeModels/CastPreview.tsx");
        clips.push(...fitMotion(root, library));
      } catch (e) {
        report.library = String(e);
      }
      const { posedClothing, checkClearance } =
        await import("/src/aniguard/clearance.ts");
      const fit = candidate ? posedClothing(root) : null,
        contacts = {};
      const { illustrate } = await import("/src/runtime/anime.ts");
      const art = illustrate(root, scene);
      const metrics = {};
      const mixer = new T.AnimationMixer(root);
      function record(name, f) {
        const raw = fit.update(),
          result = fit.measure();
        const failures = checkClearance(result, [
          "upperClothing",
          "lowerClothing",
          "patches",
          "wraps",
          "pouch",
        ]);
        (contacts[name] ??= []).push({
          f,
          failures,
          result,
          initial: raw.map((r) => r.beforeMm),
        });
      }
      async function sheet(
        name,
        y,
        h,
        w,
        pattern,
        frames = [0, 45, 90, 180, -90, -45],
        motion,
      ) {
        const canvas = document.createElement("canvas"),
          ctx = canvas.getContext("2d");
        const width = Math.round((840 * w) / h);
        renderer.setSize(width, 840);
        canvas.width = width * frames.length;
        canvas.height = 840;
        camera.left = -w / 2;
        camera.right = w / 2;
        camera.top = h / 2;
        camera.bottom = -h / 2;
        camera.updateProjectionMatrix();
        meshes.forEach((m) => (m.visible = pattern.test(m.name)));
        for (const [i, f] of frames.entries()) {
          const angle =
            ((motion ? 35 : name === "lighting" ? 0 : f) * Math.PI) / 180;
          if (motion && fit && i > 0) {
            const start = frames[i - 1];
            const n = Math.max(
              1,
              Math.ceil(
                (f - start) *
                  (typeof motion === "function"
                    ? f >= 10 && start < 10
                      ? 1
                      : 12
                    : 24),
              ),
            );
            for (let j = 1; j < n; j++) {
              const time = start + ((f - start) * j) / n;
              if (typeof motion === "function") motion(time);
              else mixer.setTime(motion.duration * time);
              record(name, time);
            }
          }
          if (typeof motion === "function") motion(f);
          else if (motion) mixer.setTime(motion.duration * f);
          camera.position.set(3 * Math.sin(angle), y, 3 * Math.cos(angle));
          camera.lookAt(0, y, 0);
          const a = name === "lighting" ? (f * Math.PI) / 180 : -0.65;
          light.position.set(Math.sin(a), 0.8, Math.cos(a));
          if (motion && fit) record(name, f);
          art.update(width, 840, 0);
          renderer.render(scene, camera);
          if (i === 0)
            metrics[name] = {
              draws: renderer.info.render.calls,
              triangles: renderer.info.render.triangles,
            };
          ctx.drawImage(renderer.domElement, i * width, 0);
        }
        await save(name, canvas.toDataURL());
      }
      await sheet("full", 0.85, 1.85, 0.86, /./);
      await sheet("face", 1.51, 0.42, 0.42, /./);
      await sheet("uncovered", 1.46, 0.36, 0.36, /AlexBody/);
      await sheet("protector", 1.42, 0.55, 0.58, /protector/);
      await sheet("hair", 1.52, 0.44, 0.44, /hair/);
      await sheet("hairBand", 1.49, 0.55, 0.58, /hair|protector/);
      await sheet("jacket", 1.08, 0.72, 0.72, /shirt/);
      await sheet("jacketWorn", 1.08, 0.72, 0.72, /./);
      await sheet("pants", 0.61, 0.67, 0.52, /trousers/);
      await sheet("pantsWorn", 0.61, 0.67, 0.52, /./);
      await sheet("outfit", 0.85, 1.85, 0.9, /^Naruto_/);
      await sheet("upper", 1.08, 0.72, 0.72, /shirt|patch|bracer/);
      await sheet(
        "lower",
        0.45,
        0.99,
        0.58,
        /trousers|wraps|pouch|shoes|shinWraps/,
      );
      await sheet(
        "lighting",
        1.47,
        0.47,
        0.45,
        /./,
        Array.from({ length: 12 }, (_, i) => i * 30),
      );
      for (const clip of clips) {
        try {
          checkClip(clip, root);
          report[clip.name] = "pass";
        } catch (e) {
          report[clip.name] = String(e);
        }
        const action = mixer.clipAction(clip);
        action.clampWhenFinished = true;
        action.setLoop(T.LoopOnce, 1).play();
        await sheet(
          clip.name,
          0.95,
          2.3,
          1.6,
          /./,
          [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1],
          clip,
        );
        mixer.stopAllAction();
      }
      const { createAttack } = await import("/src/aniguard/attack.ts");
      const attack = createAttack(root);
      attack.cycle.tap();
      let elapsed = 0;
      await sheet(
        "attack",
        0.86,
        2.05,
        1.6,
        /./,
        [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1.12, 1.46, 5, 10, 10.45, 11],
        (t) => {
          while (elapsed < t) {
            const dt = Math.min(1 / 60, t - elapsed);
            attack.update(dt);
            elapsed += dt;
          }
        },
      );
      attack.dispose();
      fit?.dispose();
      art.dispose();
      renderer.dispose();
      return { clips: report, metrics, contacts };
    }, stage === "after");
    fs.writeFileSync(output + "/motions.json", JSON.stringify(report, null, 2));

    fs.writeFileSync(
      output + "/sha256.txt",
      createHash("sha256").update(fs.readFileSync(asset)).digest("hex"),
    );
    expect(errors).toEqual([]);
    if (stage === "after")
      for (const [clip, rows] of Object.entries(report.contacts)) {
        expect(
          rows.flatMap((r) => r.failures.map((msg) => [r.f, msg])),
          clip,
        ).toEqual([]);
      }
    expect(Object.values(report.clips)).toEqual(Array(11).fill("pass"));
  });
}
