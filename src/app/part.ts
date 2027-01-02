import { ComponentType, createElement, lazy, useState } from 'react';

/**
 * Like `lazy`, but a part that is loaded already appears at once, without an empty screen before it.
 * `load` gets it early, for example while the student still looks at the first screen.
 */
export function part<Props extends object>(get: () => Promise<ComponentType<Props>>) {
  let ready: ComponentType<Props> | null = null;
  const load = () => get().then((found) => (ready = found));
  const Later = lazy(async () => ({ default: await load() }));
  const Part = (props: Props) => {
    // Chosen once: another component in its place would start from the beginning, and so would a video in it
    const [Chosen] = useState(() => ready ?? (Later as unknown as ComponentType<Props>));
    return createElement(Chosen, props);
  };
  return Object.assign(Part, { load });
}
