import { expect, it } from "vitest";
import { runLink } from "./run-link.js";
import handler from "../api/run.js";

it("allows only known levels and bounded integer scores", () => {
  expect(runLink("greybox", 0).name).toBe("Practice Plaza");
  expect(runLink("beltline-eastside", 999999999).name).toBe("BeltLine Eastside");
  for (const score of [-1, 1.2, NaN, Infinity, "1", null, 1e9]) expect(runLink("greybox", score)).toBeNull();
  for (const level of ["constructor", "__proto__", "other"]) expect(runLink(level, 1)).toBeNull();
});

it("falls back without reflecting query values or the request host", async () => {
  for (const query of ["", "score=1", "level=constructor&score=1", "level=%3Cscript%3E&score=2",
    ...["", "01", "1e2", "-1", "1.5", "1000000000", "2&score=3", "2&name=private", "2&image=0"]
      .map((score) => "level=greybox&score=" + score)]) {
    const html = await handler({ url: "/api/run?" + query, headers: { host: "untrusted.test" } },
      { setHeader() {}, end: (body) => body });
    expect(html).toContain('property="og:image" content="https://skate-atl.vercel.app/share/skate-atl-card-1200x630.jpg"');
    expect(html).not.toMatch(/untrusted|private|script>|constructor|points on/);
  }
});
