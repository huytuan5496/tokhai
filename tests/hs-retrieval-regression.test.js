import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { analyzePrincipalFunction, findTariffMatches, loadTariff } from "../server/hs-tariff.js";

const casesPath = fileURLToPath(new URL("./fixtures/hs-retrieval-cases.json", import.meta.url));
const cases = JSON.parse(await fs.readFile(casesPath, "utf8"));
const tariff = await loadTariff();

for (const fixture of cases) {
  test(`HS retrieval regression: ${fixture.id}`, () => {
    const item = {
      description: fixture.description,
      primaryDescription: fixture.primaryDescription || "",
      supplementalDescription: fixture.supplementalDescription || "",
    };
    const profile = analyzePrincipalFunction(item);
    assert.equal(profile.domain, fixture.expectedDomain);

    const rows = findTariffMatches(item, tariff, 20, { minScore: 0 });
    assert.ok(rows.length > 0, "phải có ứng viên retrieval");

    if (fixture.expectedTopHs)
      assert.equal(
        rows[0].hsCode,
        fixture.expectedTopHs,
        `ứng viên đầu phải là ${fixture.expectedTopHs}, thực tế: ${rows.slice(0, 5).map((row) => row.hsCode).join(", ")}`,
      );

    if (fixture.expectedTopPrefix)
      assert.ok(
        rows[0].hsCode.startsWith(fixture.expectedTopPrefix),
        `ứng viên đầu phải thuộc ${fixture.expectedTopPrefix}, thực tế: ${rows[0].hsCode}`,
      );

    for (const code of fixture.mustBeat || []) {
      const expected = rows.find((row) => row.hsCode === fixture.expectedTopHs);
      const competitor = rows.find((row) => row.hsCode === code);
      if (competitor)
        assert.ok(
          expected.score > competitor.score,
          `${fixture.expectedTopHs} phải xếp trên ${code}`,
        );
    }
  });
}
