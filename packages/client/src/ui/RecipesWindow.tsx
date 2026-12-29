import { inputsOf, type ItemId, ITEMS, MACHINE_IDS, MACHINES, productsOf } from "@idle/shared";
import { memo, useEffect, useRef, useState } from "react";
import { PartIcon } from "./FactoryParts";
import { formatRate } from "./format";
import { ItemName } from "./ItemName";
import { chartOf, STEP_HEIGHT, STEP_WIDTH } from "./recipeChart";

interface RecipesWindowProps {
  /** What to show at first. */
  first: ItemId | null;
  onClose(): void;
}

/** Everything that machines can make, and how. */
export function RecipesWindow({ first, onClose }: RecipesWindowProps) {
  const [product, setProduct] = useState<ItemId>(first ?? productsOf(MACHINE_IDS[0]!)[0]!);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
    dialog.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <dialog
      ref={dialog}
      className="recipes"
      aria-label="Recipes"
      onClose={onClose}
      // Keys must not change the factory behind it.
      onKeyDown={(event) => event.stopPropagation()}
    >
      <header>
        <strong>Recipes</strong>
        <button type="button" aria-label="Close recipes" onClick={onClose}>
          ✕
        </button>
      </header>
      <div className="recipe-columns">
        <nav className="recipe-list" aria-label="All recipes">
          {MACHINE_IDS.map((machine) => (
            <section key={machine} aria-label={MACHINES[machine].name}>
              <h2>
                <PartIcon kind={machine} />
                {MACHINES[machine].name}
              </h2>
              <ul>
                {productsOf(machine).map((id) => (
                  <li key={id}>
                    <button type="button" aria-pressed={id === product} onClick={() => setProduct(id)}>
                      <ItemName id={id} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </nav>
        <RecipeDetail key={product} product={product} onChoose={setProduct} />
      </div>
    </dialog>
  );
}

interface RecipeDetailProps {
  product: ItemId;
  onChoose(item: ItemId): void;
}

const RecipeDetail = memo(function RecipeDetail({ product, onChoose }: RecipeDetailProps) {
  const { name, recipe } = ITEMS[product];
  const { width, height, steps, lines } = chartOf(product);
  const scroll = useRef<HTMLDivElement>(null);
  // Long chains do not fit on small screens. The product is on the right.
  useEffect(() => {
    scroll.current?.scrollTo({ left: width });
  }, [width]);
  if (!recipe) return null;
  return (
    <section className="recipe-detail" aria-label={name}>
      <h2>{name}</h2>
      <RecipeText product={product} />
      <p className="muted">
        What keeps one {MACHINES[recipe.machine].name.toLowerCase()} busy. Numbers on the lines are units for each cycle.
      </p>
      <div ref={scroll} className="recipe-scroll">
        <div className="recipe-chart" style={{ width, height }} data-testid="recipe-chart">
          <svg width={width} height={height} aria-hidden="true">
            {lines.map(({ key, item, path }) => (
              <path key={key} d={path} stroke={ITEMS[item].color} className="recipe-line" />
            ))}
            {lines.map(
              ({ key, item, end }) =>
                end && (
                  <g key={key} transform={`translate(${end.x} ${end.y})`}>
                    <path d="M-7 -4.5 0 0 -7 4.5z" fill={ITEMS[item].color} />
                    <text x="-9" y="4">
                      {end.units}×
                    </text>
                  </g>
                ),
            )}
          </svg>
          {steps.map(({ item, x, y, rate, machines }) => {
            const machine = ITEMS[item].recipe?.machine;
            return (
              <button
                key={item}
                type="button"
                className={item === product ? "recipe-step recipe-product" : "recipe-step"}
                style={{
                  left: x,
                  top: y,
                  width: STEP_WIDTH,
                  height: STEP_HEIGHT,
                  borderLeftColor: machine ? MACHINES[machine].color : "#9aa7bd",
                }}
                disabled={!machine || item === product}
                onClick={() => onChoose(item)}
              >
                <ItemName id={item} />
                <span className="muted">
                  {machine ? `${formatCount(machines)} × ${MACHINES[machine].name}` : "Mined"}
                </span>
                <span className="muted">{formatRate(rate)}</span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
});

const formatCount = (count: number) => count.toLocaleString("en", { maximumFractionDigits: 2 });

/** One step, at full speed. */
export function RecipeText({ product }: { product: ItemId }) {
  const { recipe } = ITEMS[product];
  if (!recipe) return null;
  const perMinute = 60 / recipe.seconds;
  return (
    <p className="recipe">
      {inputsOf(recipe).map(([id, units]) => (
        <span key={id}>
          {units} <ItemName id={id} /> <span className="muted">{formatRate(units * perMinute)}</span>
        </span>
      ))}
      <span>
        → {recipe.output} <ItemName id={product} />{" "}
        <span className="muted">
          {formatRate(recipe.output * perMinute)}, {recipe.seconds} s each cycle
        </span>
      </span>
    </p>
  );
}
