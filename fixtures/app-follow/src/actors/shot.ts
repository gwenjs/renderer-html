import {
  defineActor,
  defineActorPool,
  onStart,
  useEntityId,
  useSelf,
  useTransform,
} from "#gwen/actor";
import { onUpdate } from "#gwen/system";
import { useHTML } from "@gwenjs/renderer-html";

/** An actor with an element that follows it: mounted and followed in `onStart`, as the docs show. */
function shot(kind: string, y: number): () => void {
  return () => {
    const id = useEntityId();
    const self = useSelf();
    const transform = useTransform();
    const html = useHTML("world", String(id));
    onStart(() => {
      transform.setPosition(300, y);
      html.mount(`<div data-shot="${kind}" style="width:10px;height:10px;background:red"></div>`);
      html.follow(id);
    });
    onUpdate((dt) => {
      transform.translate(300 * dt, 0);
      if (transform.world.x > 350) self.release();
    });
  };
}

export const Bullet = defineActor(shot("bullet", 200));
export const Pooled = defineActor(shot("pooled", -200));
export const PooledPool = defineActorPool(Pooled, { size: 2 });

/** A blue flag of 40 x 20 with a red square in its top left corner, which is on the actor. */
function flag(): void {
  const id = useEntityId();
  const html = useHTML("world", String(id));
  onStart(() => {
    html.mount(
      '<div style="width:40px;height:20px;background:linear-gradient(#f00,#f00) 0 0/10px 10px no-repeat #00f"></div>',
    );
    html.follow(id);
  });
}
export const Flag = defineActor(flag);

/** A flag that turns round every 7 steps, with what it carries. */
export const Turner = defineActor(() => {
  flag();
  const transform = useTransform();
  let step = 0;
  onUpdate(() => {
    step += 1;
    if (step % 7 === 0) transform.scaleTo(step % 14 === 0 ? 1 : -1, 1);
  });
});

/** A 40 x 10 bar, which the scene spawns turned and scaled: centred on its actor, or in the flow of its slot. */
export const Bar = defineActor((props: { name: string; flow?: true }) => {
  const centred = props.flow ? "" : "position:absolute;left:-20px;top:-5px;";
  const id = useEntityId();
  const html = useHTML("world", String(id));
  onStart(() => {
    html.mount(
      `<div data-bar="${props.name}" style="${centred}width:40px;height:10px;background:blue"></div>`,
    );
    html.follow(id);
  });
});
