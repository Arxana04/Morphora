import { chromium } from "@playwright/test";
import fs from "node:fs";
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const png = await page.evaluate(
    async (svg) => {
      const image = new Image();
      image.src = "data:image/svg+xml;base64," + btoa(svg);
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1024;
      canvas.getContext("2d").drawImage(image, 0, 0);
      return canvas.toDataURL().split(",")[1];
    },
    fs.readFileSync(new URL("face.svg", import.meta.url), "utf8"),
  );
  fs.writeFileSync(
    new URL("face.png", import.meta.url),
    Buffer.from(png, "base64"),
  );
} finally {
  await browser.close();
}
