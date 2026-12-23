import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { prisma } from "../src/lib/prisma.js";

describe("W10 learner_skill_states Bayesian/FSRS columns", () => {
  let userId: string;
  let courseId: string;
  let skillId: string;

  beforeAll(async () => {
    userId = randomUUID();
    courseId = randomUUID();
    skillId = randomUUID();
    await prisma.user.create({
      data: { id: userId, email: `w10-state-${randomUUID()}@sopiskill.test`, passwordHash: "fixture" },
    });
    await prisma.course.create({
      data: { id: courseId, ownerId: userId, title: "W10 State", status: "draft" },
    });
    await prisma.skill.create({
      data: { id: skillId, courseId, skillKey: "W10-STATE", name: "W10 State Skill" },
    });
  });

  afterAll(async () => {
    await prisma.learnerSkillState.deleteMany({ where: { userId } });
    await prisma.skill.deleteMany({ where: { id: skillId } });
    await prisma.course.deleteMany({ where: { id: courseId } });
    await prisma.user.deleteMany({ where: { id: userId } });
  });

  it("old row receives rule_based defaults and unique (userId, skillId) remains", async () => {
    const old = await prisma.learnerSkillState.create({
      data: { userId, skillId },
    });
    expect(old.alpha).toBe(1);
    expect(old.beta).toBe(1);
    expect(old.effectiveEvidence).toBe(0);
    expect(old.stability).toBeNull();
    expect(old.difficulty).toBeNull();
    expect(old.lastReviewAt).toBeNull();
    expect(old.olmState).toBeNull();
    await expect(prisma.learnerSkillState.create({
      data: { userId, skillId },
    })).rejects.toMatchObject({ code: "P2002" });
  });

  it("new Bayesian/FSRS values write and read back", async () => {
    const now = new Date();
    const state = await prisma.learnerSkillState.update({
      where: { userId_skillId: { userId, skillId } },
      data: {
        modelType: "bayesian_fsrs6",
        modelVersion: "bayesian-fsrs6-v1",
        alpha: 3.5,
        beta: 2,
        effectiveEvidence: 1.25,
        stability: 8.2,
        difficulty: 4.1,
        lastReviewAt: now,
        olmState: { state: "developing", retrievability: 0.72 },
      },
    });
    expect(state.alpha).toBe(3.5);
    expect(state.beta).toBe(2);
    expect(state.effectiveEvidence).toBe(1.25);
    expect(state.stability).toBe(8.2);
    expect(state.difficulty).toBe(4.1);
    expect(state.lastReviewAt?.getTime()).toBe(now.getTime());
    expect(state.olmState).toMatchObject({ state: "developing" });
  });
});
