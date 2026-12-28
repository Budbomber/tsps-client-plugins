/** What the server's Living Player plugin says, checked before it is shown: it arrives from a server the client does not control. */
export type Status = { total: number; running: boolean; playing: number; most: number; missing: string[]; memory: { used: number; most: number } };
export type Row = { name: string; doing: string | null; step: string | null; total: number | null };
export type Listing = { from: number; of: number; rows: Row[] };
export type One = Row & {
    why: string | null; went: string | null; goal: string | null; combat: number | null; quests: number | null;
    at: { x: number; y: number; z: number } | null; recent: { at: number; text: string }[];
};
/** Requests, as the server plugin reads them. */
export type Request = { type: "status" } | { type: "list"; from: number; find: string } | { type: "one"; name: string } | { type: "do"; words: string[] };
export const PAGE = 25;

const record = (value: unknown): Record<string, unknown> | undefined =>
    value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
const count = (value: unknown): number | undefined => (Number.isInteger(value) && (value as number) >= 0 ? (value as number) : undefined);
const text = (value: unknown): string | null => (typeof value === "string" ? value.slice(0, 240) : null);
const items = (value: unknown, most: number): unknown[] => (Array.isArray(value) ? value.slice(0, most) : []);

function readRow(value: unknown): Row | undefined {
    const row = record(value), name = text(row?.name);
    return row && name ? { name, doing: text(row.doing), step: text(row.step), total: count(row.total) ?? null } : undefined;
}

export class LivingPlayersState {
    /** Undefined until the server answers as one with the plugin does to an administrator. */
    status?: Status;
    list?: Listing;
    one?: One;
    /** What the last button or a missing character had to say. */
    said?: string;
    find = "";

    clear(): void {
        this.status = this.list = this.one = this.said = undefined;
        this.find = "";
    }

    /** Takes one message; false for one that changes nothing. */
    accept(value: unknown): boolean {
        const data = record(value);
        switch (data?.type) {
            case "unavailable": // no such plugin on this server
            case "refused": // not, or no longer, an administrator
                this.clear();
                return true;
            case "status": {
                const memory = record(data.memory), [total, playing, most] = [data.total, data.playing, data.most].map(count);
                if (total === undefined || playing === undefined || most === undefined) return false;
                this.status = { total, playing, most, running: data.running === true,
                    missing: items(data.missing, 8).map(text).filter((entry): entry is string => !!entry),
                    memory: { used: count(memory?.used) ?? 0, most: count(memory?.most) ?? 0 } };
                return true;
            }
            case "list": {
                const from = count(data.from), of = count(data.of);
                if (from === undefined || of === undefined) return false;
                this.list = { from, of, rows: items(data.rows, PAGE).map(readRow).filter((row): row is Row => !!row) };
                return true;
            }
            case "one": {
                const row = readRow(data), at = record(data.at);
                if (!row) return false;
                const [x, y, z] = [at?.x, at?.y, at?.z].map(count);
                this.one = { ...row, why: text(data.why), went: text(data.went), goal: text(data.goal), combat: count(data.combat) ?? null,
                    quests: count(data.quests) ?? null, at: x === undefined || y === undefined ? null : { x, y, z: z ?? 0 },
                    recent: items(data.recent, 8).map(record).flatMap(entry => {
                        const line = text(entry?.text);
                        return line ? [{ at: Number(entry?.at) || 0, text: line }] : [];
                    }) };
                return true;
            }
            case "gone":
                this.said = `${text(data.name) ?? "That character"} is not playing now.`;
                this.one = undefined;
                return true;
            case "said":
                this.said = text(data.text) ?? undefined;
                return true;
            default:
                return false;
        }
    }
}
