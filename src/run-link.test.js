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

it("renders every level label and links the rink preview to its opt-in route", async () => {
  for (const level of ["greybox", "beltline-eastside", "rink"]) {
    const { url } = runLink(level, 123456789);
    const bytes = await handler({ url: url + "&image=1" }, { setHeader() {}, end: body => body });
    expect(bytes.subarray(0, 3).toString("hex")).toBe("ffd8ff");
  }
  const run = runLink("rink", 1500);
  expect(run).toEqual({ name: "Rink Finale", url: "https://skate-atl.vercel.app/api/run?level=rink&score=1500" });
  const html = await handler({ url: run.url, headers: { host: "untrusted.test" } }, { setHeader() {}, end: body => body });
  expect(html).toContain('href="/?level=rink&amp;rink=1"');
  expect(html).toContain("1,500 points on Rink Finale");
  expect(html).not.toContain("untrusted");
});
