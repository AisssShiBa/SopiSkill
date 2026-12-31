import { describe, expect, it } from "vitest";
import { splitSourceText } from "../src/services/source-chunking.service.js";

describe("splitSourceText", () => {
    it("extracts academic paper sections and ignores numbered list items", () => {
        const sample = [
            "In Search of an Understandable Consensus Algorithm",
            "Diego Ongaro and John Ousterhout",
            "Abstract",
            "Raft is a consensus algorithm for managing a replicated log.",
            "1 Introduction",
            "Consensus algorithms allow a collection of machines to work as a coherent group.",
            "5 The Raft consensus algorithm",
            "Receiver implementation:",
            "1. Reply false if term < currentTerm (§5.1)",
            "2. If votedFor is null or candidateId, grant vote (§5.2, §5.4)",
            "5.1 Raft basics",
            "A Raft cluster contains several servers; five is a typical number.",
            "5.4.1 Election restriction",
            "In any leader-based consensus algorithm, the leader must eventually store all committed log entries.",
            "6 Cluster membership changes",
            "So far we have assumed that the configuration is fixed.",
            "References",
            "[1] Lamport, L. Paxos made simple.",
        ].join("\n");

        const sections = splitSourceText(sample);
        const titles = sections.map((s) => s.title);

        expect(titles).toContain("Abstract");
        expect(titles).toContain("1 Introduction");
        expect(titles).toContain("5 The Raft consensus algorithm");
        expect(titles).toContain("5.1 Raft basics");
        expect(titles).toContain("5.4.1 Election restriction");
        expect(titles).toContain("6 Cluster membership changes");
        expect(titles).toContain("References");
        expect(titles.some((t) => t.includes("Reply false"))).toBe(false);
        expect(titles.some((t) => t.includes("votedFor"))).toBe(false);
    });

    it("extracts explicit Vietnamese chapters", () => {
        const sample = [
            "Chương 1: Giới thiệu cấu trúc dữ liệu",
            "Nội dung chương một về mảng và danh sách liên kết.",
            "Chương 2: Cây nhị phân và duyệt cây",
            "Nội dung chương hai về cây nhị phân tìm kiếm.",
        ].join("\n");

        const sections = splitSourceText(sample);
        expect(sections.map((s) => s.title)).toEqual([
            "Chương 1: Giới thiệu cấu trúc dữ liệu",
            "Chương 2: Cây nhị phân và duyệt cây",
        ]);
    });
});
