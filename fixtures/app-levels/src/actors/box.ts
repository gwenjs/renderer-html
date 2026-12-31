import { defineActor, definePrefab, useStates } from "#gwen/actor";
import { defineComponent, Types } from "#gwen/core";
import { getCurrentScope } from "@gwenjs/kit";
import { useBox } from "@gwenjs/renderer-html/visual";

interface Props {
  color: `#${string}`;
}

const Life = defineComponent({ name: "Life", schema: { left: Types.i32 }, defaults: { left: 1 } });

/** A box of its level. */
export const Crate = defineActor("Crate", definePrefab([Life]), ({ color }: Props) => {
  useBox({ w: 40, h: 40, color });
});

/** It draws nothing, until its level wakes: its new state has a box. */
export const Guard = defineActor("Guard", definePrefab([Life]), ({ color }: Props) => {
  const mood = useStates("rest", {
    rest: {},
    greet: { enter: () => void useBox({ w: 40, h: 40, color }) },
  });
  getCurrentScope()?.onStateChange((_, before) => {
    if (before === "asleep") mood.go("greet");
  });
});
