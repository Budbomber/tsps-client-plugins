import { strict as assert } from "node:assert";
import { InputManager } from "../game/InputManager";
import { processWidgetKeyboardInput } from "../game/widgets/input/widgetKeyboardInput";
import { ChatPastePlugin, MAX_PASTE_LENGTH, isPasteShortcut, pasteText } from "../game/plugins/chatpaste/ChatPastePlugin";

const key = (code: string, mods: Partial<Record<"ctrlKey" | "metaKey" | "altKey", boolean>> = {}) =>
    ({ code, key: code.replace("Key", "").toLowerCase(), ctrlKey: false, metaKey: false, altKey: false, ...mods }) as KeyboardEvent;

assert.ok(isPasteShortcut(key("KeyV", { ctrlKey: true })));
assert.ok(isPasteShortcut(key("KeyV", { metaKey: true })), "Cmd+V");
assert.ok(!isPasteShortcut(key("KeyV")), "a plain v is typed");
assert.ok(!isPasteShortcut(key("KeyC", { ctrlKey: true })));
assert.ok(!isPasteShortcut(key("KeyV", { ctrlKey: true, altKey: true })));

assert.equal(pasteText("::tele 3222\r\n3218\t0"), "::tele 3222 3218 0", "one line");
assert.equal(pasteText("café \u{1F600}!"), "café !", "Latin-1 stays, emoji go");
assert.equal(pasteText("x".repeat(200)).length, MAX_PASTE_LENGTH);

// The plugin: lets the shortcut through to the browser, then types the paste.
type Keys = { keyTyped: number; keyPressed: number; code: string };
/** A client with only the method the current client has (`enqueueEdit`) or only the older one. */
function standIn(kind: "edit" | "typedChar") {
    let filter: ((type: string, event: any) => boolean) | undefined;
    const typed: number[] = [];
    const calls: string[] = [];
    const input: Record<string, unknown> = {
        addInputFilter: (f: (type: string, event: any) => boolean) => ((filter = f), () => (filter = undefined)),
    };
    if (kind === "edit") {
        input.enqueueEdit = (edit: () => Iterable<Keys>) => {
            calls.push("edit");
            for (const k of edit()) {
                assert.equal(k.keyTyped, -1, "a typed character, not a key press");
                typed.push(k.keyPressed);
            }
        };
    } else {
        input.enqueueTypedChar = (c: number) => void (calls.push("char"), typed.push(c));
    }
    return { input, typed, calls, filter: () => filter };
}

for (const kind of ["edit", "typedChar"] as const) {
    const client = standIn(kind);
    const { input, typed, calls } = client;
    const listeners = new Map<string, (e: Event) => void>();
    const target = {
        addEventListener: (type: string, fn: any) => void listeners.set(type, fn),
        removeEventListener: (type: string) => void listeners.delete(type),
    };
    const plugin = new ChatPastePlugin(input as any, target as any);
    void plugin.start();
    assert.equal(client.filter()?.("keyPressed", key("KeyV", { ctrlKey: true })), true, "the game skips Ctrl+V");
    assert.equal(client.filter()?.("keyPressed", key("KeyA")), false);
    assert.equal(client.filter()?.("mousePressed", {}), false);

    let prevented = false;
    const paste = (text: string, tagName = "CANVAS") =>
        listeners.get("paste")!({
            clipboardData: { getData: () => text },
            target: { tagName, isContentEditable: false },
            preventDefault: () => (prevented = true),
        } as unknown as Event);
    paste("hi all");
    assert.equal(String.fromCharCode(...typed), "hi all", kind + ": in order, once");
    assert.equal(calls.length, kind === "edit" ? 1 : 6, kind + ": one edit for the paste, or one call a character");
    assert.ok(prevented);
    typed.length = 0;
    paste("into a panel field", "INPUT");
    assert.deepEqual(typed, [], "pastes into the page's own inputs are theirs");
    paste("é\u0001\u{1F600}x");
    assert.equal(String.fromCharCode(...typed), "éx", kind + ": only characters the game can draw");
    typed.length = 0;
    paste("y".repeat(200));
    assert.equal(typed.length, MAX_PASTE_LENGTH, kind + ": an 80-character line, no more");

    void plugin.stop();
    assert.equal(client.filter(), undefined);
    assert.equal(listeners.size, 0);
}

// A client with neither method types nothing, and a paste does not throw.
{
    const input = { addInputFilter: () => () => undefined };
    const listeners = new Map<string, (e: Event) => void>();
    const plugin = new ChatPastePlugin(input as any, {
        addEventListener: (type: string, fn: any) => void listeners.set(type, fn),
        removeEventListener: () => undefined,
    } as any);
    void plugin.start();
    listeners.get("paste")!({
        clipboardData: { getData: () => "hello" }, target: { tagName: "CANVAS" }, preventDefault: () => undefined,
    } as unknown as Event);
}

// The client's own input manager and its widget keyboard code, whichever client this runs on:
// the paste reaches an open prompt in order and once, and counts as keyboard activity.
{
    let ms = 0;
    const input = new InputManager();
    (input as any).nowMs = () => ms;
    const listeners = new Map<string, (e: Event) => void>();
    const plugin = new ChatPastePlugin(input, {
        addEventListener: (type: string, fn: any) => void listeners.set(type, fn),
        removeEventListener: (type: string) => void listeners.delete(type),
    } as any);
    void plugin.start();
    const vm = { inputDialogType: 3, inputDialogString: "" };
    const varcs = new Map<number, string>();
    const deps: any = {
        getCs2Vm: () => vm,
        getVarManager: () => ({ setVarcString: (id: number, v: string) => void varcs.set(id, v), getVarcInt: () => 0 }),
        getPendingInputDialogAction: () => null,
        getPendingTradeQuantityAction: () => null,
        getCustomInterfaces: () => ({ handleSearchKeyEvents: () => false }),
    };
    const widgetManager: any = { rootInterface: -1, interfaceParents: new Map() };
    const frame: any = { input, mx: 0, my: 0 };
    ms = 700;
    input.noteActivity();
    ms = 900;
    listeners.get("paste")!({
        clipboardData: { getData: () => "::tele 3222 3218 0" },
        target: { tagName: "CANVAS" },
        preventDefault: () => undefined,
    } as unknown as Event);
    assert.equal(input.lastInputTimeMs, 900, "a paste is activity");
    assert.equal(input.idleTime, 0);
    processWidgetKeyboardInput(deps, frame, widgetManager);
    assert.equal(vm.inputDialogString, "::tele 3222 3218 0", "the open prompt took the paste in order, once");
    assert.equal(varcs.get(335), "::tele 3222 3218 0");
    void plugin.stop();
}

console.log("chat-paste-plugin: ok");
