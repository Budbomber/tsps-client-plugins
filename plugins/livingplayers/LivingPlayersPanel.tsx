import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { NavigationButton } from "@runelite/client/ui/NavigationButton";
import type { LivingPlayersPlugin } from "./LivingPlayersPlugin";
import { PAGE, type One, type Option, type Value } from "./LivingPlayersState";
import "./LivingPlayersPanel.css";

function PeopleIcon({ label }: { label: string }): JSX.Element {
    return (
        <svg className="rl-sidebar-icon-svg" viewBox="0 0 24 24" role="img" aria-label={label}>
            <g stroke="#8bc34a" fill="none">
                <circle cx="9" cy="8" r="3.5" />
                <path d="M2.5 20c0-4 3-6.5 6.5-6.5s6.5 2.5 6.5 6.5" />
                <circle cx="17" cy="9" r="2.5" />
                <path d="M17 14c2.7 0 4.5 2 4.5 5" />
            </g>
        </svg>
    );
}

const fact = (label: string, value: string | number | null) =>
    value === null || value === "" ? null : (
        <div className="living-fact">
            <dt>{label}</dt>
            <dd>{value}</dd>
        </div>
    );

function Character({ one, back }: { one: One; back: () => void }): JSX.Element {
    return (
        <>
            <button type="button" className="rl-sidebar-text-button" onClick={back}>
                Back to the list
            </button>
            <h3 className="living-name">{one.name}</h3>
            <dl className="living-facts">
                {fact("Doing", one.doing)}
                {fact("Now", one.step)}
                {fact("Why", one.why)}
                {fact("Goal", one.goal)}
                {fact("Last step", one.went && one.went.toLowerCase().replace(/_/g, " "))}
                {fact("Combat level", one.combat)}
                {fact("Total level", one.total)}
                {fact("Quests done", one.quests)}
                {fact("At", one.at && `${one.at.x}, ${one.at.y}, ${one.at.z}`)}
            </dl>
            {one.recent.length ? (
                <>
                    <h4 className="living-heading">Lately</h4>
                    <ul className="living-recent">
                        {one.recent.map((entry, index) => (
                            <li key={index}>{entry.text}</li>
                        ))}
                    </ul>
                </>
            ) : null}
        </>
    );
}

/** One setting. A switch or a choice is sent when it is made; a number or a text when it is saved. */
function Setting({ option, set }: { option: Option; set: (value: Value) => void }): JSX.Element {
    const { type, value, label, help, min, max, values } = option;
    const [draft, setDraft] = useState(String(value));
    const typed = type === "number" ? Number(draft) : draft.trim();
    const ready = draft.trim() !== "" && typed !== value && (typeof typed !== "number" || (typed >= (min ?? -Infinity) && typed <= (max ?? Infinity)));
    return (
        <li>
            <label>
                <strong>{label}</strong>
                {type === "boolean" ? (
                    <input type="checkbox" checked={value === true} onChange={event => set(event.target.checked)} />
                ) : type === "enum" ? (
                    <select value={String(value)} onChange={event => set(event.target.value)}>
                        {values.map(choice => (
                            <option key={choice.value} value={choice.value}>
                                {choice.label}
                            </option>
                        ))}
                    </select>
                ) : (
                    <input type={type === "number" ? "number" : "text"} step="any" min={min} max={max} maxLength={40} value={draft}
                        onChange={event => setDraft(event.target.value)} onKeyDown={event => { if (event.key === "Enter" && ready) set(typed); }} />
                )}
            </label>
            {typed !== value && (type === "number" || type === "string") ? (
                <button type="button" className="rl-sidebar-text-button" disabled={!ready} onClick={() => set(typed)}>
                    Save
                </button>
            ) : null}
            {help ? <p>{help}</p> : null}
        </li>
    );
}

function Settings({ settings, plugin }: { settings: Option[]; plugin: LivingPlayersPlugin }): JSX.Element {
    return (
        <>
            <button type="button" className="rl-sidebar-text-button" onClick={() => plugin.back()}>
                Back to the list
            </button>
            {settings.length ? (
                <ul className="living-settings">
                    {settings.map(option => (
                        <Setting key={`${option.key} ${option.value}`} option={option} set={value => plugin.set(option.key, value)} />
                    ))}
                </ul>
            ) : (
                <p className="rl-sidebar-panel-copy">Waiting for the server.</p>
            )}
        </>
    );
}

/** How many there are, the buttons, then the list, one character or the settings. */
export function LivingPlayersPanel({ plugin }: { plugin: LivingPlayersPlugin }): JSX.Element {
    const subscribe = useCallback((listener: () => void) => plugin.subscribe(listener), [plugin]);
    const getSnapshot = useCallback(() => plugin.getState(), [plugin]);
    const { status, list, one, said, find, settings } = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
    const [amount, setAmount] = useState("5");
    const [stopping, setStopping] = useState(false);
    useEffect(() => plugin.opened(), [plugin]);
    if (!status) return <p className="rl-sidebar-panel-copy">Waiting for the server.</p>;
    const valid = /^[1-9]\d{0,3}$/.test(amount);
    const last = list ? list.from + list.rows.length : 0;
    return (
        <div className="rl-sidebar-panel-content rl-sidebar-scrollable living-panel">
            <p className="rl-sidebar-panel-copy">
                <strong>{status.playing}</strong> playing now, {status.total} in all ({status.running ? "running" : "stopped"}). At most {status.most}.
                <br />
                Server memory: {status.memory} MB.
            </p>
            {status.missing.length ? (
                <p className="rl-sidebar-panel-copy living-warning" role="alert">
                    Missing: {status.missing.join(", ")}.
                </p>
            ) : null}
            <div className="living-buttons">
                <label>
                    Number
                    <input type="number" min={1} max={9999} step={1} value={amount} onChange={event => setAmount(event.target.value)} />
                </label>
                <button type="button" className="rl-sidebar-text-button" disabled={!valid} onClick={() => plugin.run("add", amount)}>
                    Add
                </button>
                <button type="button" className="rl-sidebar-text-button" disabled={!valid || !status.total} onClick={() => plugin.run("remove", amount)}>
                    Remove
                </button>
            </div>
            <div className="living-buttons">
                {!status.running ? (
                    <button type="button" className="rl-sidebar-text-button" disabled={!status.total} onClick={() => plugin.run("start")}>
                        Start all
                    </button>
                ) : stopping ? (
                    <>
                        <button type="button" className="rl-sidebar-text-button" onClick={() => { setStopping(false); plugin.run("stop"); }}>
                            Log out all {status.total}
                        </button>
                        <button type="button" className="rl-sidebar-text-button" onClick={() => setStopping(false)}>
                            Keep them
                        </button>
                    </>
                ) : (
                    <button type="button" className="rl-sidebar-text-button" onClick={() => setStopping(true)}>
                        Stop all
                    </button>
                )}
                {settings ? null : (
                    <button type="button" className="rl-sidebar-text-button" onClick={() => plugin.openSettings()}>
                        Settings
                    </button>
                )}
            </div>
            {said ? (
                <p className="rl-sidebar-panel-copy" role="status">
                    {said}
                </p>
            ) : null}
            {settings ? (
                <Settings settings={settings} plugin={plugin} />
            ) : one ? (
                <Character one={one} back={() => plugin.back()} />
            ) : (
                <>
                    <input className="living-find" type="search" value={find} maxLength={20} placeholder="Find by name" aria-label="Find by name"
                        onChange={event => plugin.find(event.target.value)} />
                    <ul className="living-list">
                        {list?.rows.map(row => (
                            <li key={row.name}>
                                <button type="button" onClick={() => plugin.show(row.name)}>
                                    <strong>{row.name}</strong>
                                    <span>{row.step ?? row.doing ?? "Just logged in"}</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                    {list && list.of > 0 ? (
                        <div className="living-buttons">
                            <button type="button" className="rl-sidebar-text-button" disabled={list.from === 0} onClick={() => plugin.page(list.from - PAGE)}>
                                Previous
                            </button>
                            <span>
                                {list.from + 1} to {last} of {list.of}
                            </span>
                            <button type="button" className="rl-sidebar-text-button" disabled={last >= list.of} onClick={() => plugin.page(list.from + PAGE)}>
                                Next
                            </button>
                        </div>
                    ) : (
                        <p className="rl-sidebar-panel-copy">{find ? "Nobody by that name is playing." : "Nobody is playing."}</p>
                    )}
                </>
            )}
        </div>
    );
}

export function createLivingPlayersNavigationButton(plugin: LivingPlayersPlugin): NavigationButton {
    return NavigationButton.builder()
        .tooltip("Living Players")
        .icon(PeopleIcon)
        .priority(90)
        .panel(() => <LivingPlayersPanel plugin={plugin} />)
        .build();
}
