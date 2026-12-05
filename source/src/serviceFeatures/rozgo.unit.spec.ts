import { describe, expect, it, vi } from "vitest";
import type { App, Editor, EditorSuggestContext, TFile } from "@/deps.ts";
import { RozgoSuggest } from "./rozgo.ts";

vi.mock("@/deps.ts", () => ({ EditorSuggest: class {} }));
vi.mock("rozgo-editor", () => ({
    createDateResolver: () => (query: string, readProperty?: (key: string) => unknown) => {
        if (query === "due tareekh se 7 din pehle" && readProperty?.("due") === "2027-01-20") return ["2027-01-13"];
        if (query === "yesterday") return ["2026-12-04"];
        if (query === "two days later") return ["2026-12-07"];
        if (query === "three days later") return ["2026-12-08"];
        if (query === "12 June 2020") return ["2020-06-12"];
        if (query === "next 2 Mondays") return ["2027-01-04", "2027-01-11"];
        return [];
    },
}));

function fixture(line: string, markdown = false) {
    const enabledPlugins = new Set<string>();
    const note = { path: "projects/plan.md" } as TFile;
    const app = {
        plugins: { manifests: {}, enabledPlugins },
        vault: { getConfig: () => markdown },
        metadataCache: { getFileCache: vi.fn(() => ({ frontmatter: { Due: "2027-01-20" } })) },
    };
    const editor = {
        getLine: () => line,
        getRange: vi.fn(() => line.slice(line.indexOf("@"))),
        replaceRange: vi.fn(),
    };
    const suggest = new RozgoSuggest(app as unknown as App);
    const trigger = () => suggest.onTrigger({ line: 0, ch: line.length }, editor as unknown as Editor, note);
    const context = (): EditorSuggestContext => {
        const match = trigger();
        if (!match) throw new Error("Expected an editor suggestion");
        return { ...match, editor: editor as unknown as Editor, file: note };
    };
    return { app, note, editor, suggest, trigger, context, enabledPlugins };
}

describe("Diwan date suggestions", () => {
    it("reads the query's Note and inserts a date link", () => {
        const { app, note, editor, suggest, context } = fixture("Allow @due tareekh se 7 din pehle");
        const dateContext = context();
        const [suggestion] = suggest.getSuggestions(dateContext);
        suggest.context = dateContext;
        suggest.selectSuggestion(suggestion);
        expect(app.metadataCache.getFileCache).toHaveBeenCalledWith(note);
        expect(editor.replaceRange).toHaveBeenCalledWith("[[2027-01-13]]", dateContext.start, dateContext.end);
    });

    it("inserts each recurrence in the vault's preferred link style", () => {
        const { editor, suggest, context } = fixture("@next 2 Mondays", true);
        const dateContext = context();
        suggest.context = dateContext;
        suggest.selectSuggestion(suggest.getSuggestions(dateContext)[0]);
        expect(editor.replaceRange).toHaveBeenCalledWith(
            "[2027-01-04](2027-01-04.md), [2027-01-11](2027-01-11.md)",
            dateContext.start,
            dateContext.end
        );
    });

    it("defers to standalone Rozgo and avoids e-mail addresses", () => {
        const { enabledPlugins, trigger } = fixture("@next 2 Mondays");
        enabledPlugins.add("nldates-revived");
        expect(trigger()).toBeNull();
        expect(fixture("test@example.org").trigger()).toBeNull();
    });

    it("rechecks the standalone plug-in while a suggestion is open", () => {
        const { context, editor, enabledPlugins, suggest, trigger } = fixture("@next 2 Mondays");
        const dateContext = context();
        const [suggestion] = suggest.getSuggestions(dateContext);
        suggest.context = dateContext;
        enabledPlugins.add("nldates-revived");
        expect(suggest.getSuggestions(dateContext)).toEqual([]);
        suggest.selectSuggestion(suggestion);
        expect(editor.replaceRange).not.toHaveBeenCalled();
        enabledPlugins.delete("nldates-revived");
        expect(trigger()).not.toBeNull();
        expect(suggest.getSuggestions(dateContext)).toEqual([suggestion]);
    });

    it.each([
        ["@yes", "2026-12-04"],
        ["@two days later", "2026-12-07"],
        ["@three  days later", "2026-12-08"],
        ["@12 June 2020", "2020-06-12"],
    ])("inserts the resolved date for %s", (line, date) => {
        const { context, editor, suggest } = fixture(line);
        const dateContext = context();
        suggest.context = dateContext;
        const [suggestion] = suggest.getSuggestions(dateContext);
        suggest.selectSuggestion(suggestion);
        expect(editor.replaceRange).toHaveBeenCalledWith(`[[${date}]]`, dateContext.start, dateContext.end);
    });

    it("keeps an unresolved or changed query in the editor", () => {
        const unresolved = fixture("@unrecognised text");
        expect(unresolved.suggest.getSuggestions(unresolved.context())).toEqual([]);

        const { editor, suggest, context } = fixture("@next 2 Mondays");
        const dateContext = context();
        suggest.context = dateContext;
        const [suggestion] = suggest.getSuggestions(dateContext);
        editor.getRange.mockReturnValue("@next 3 Mondays");
        suggest.selectSuggestion(suggestion);
        expect(editor.replaceRange).not.toHaveBeenCalled();
    });
});
