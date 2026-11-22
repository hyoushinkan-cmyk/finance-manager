export type AmountExpressionResult =
  | { status: "empty" }
  | { status: "invalid" }
  | { status: "division-by-zero" }
  | { status: "non-finite" }
  | { status: "valid"; value: number };

class ExpressionError extends Error {
  constructor(readonly status: "invalid" | "division-by-zero" | "non-finite") {
    super(status);
  }
}

/** Safely evaluates basic arithmetic without executing user-provided code. */
export function evaluateAmountExpression(expression: string): AmountExpressionResult {
  const source = expression.replace(/[×x]/gi, "*").replace(/÷/g, "/");
  if (!source.trim()) return { status: "empty" };

  let position = 0;

  const skipWhitespace = () => {
    while (/\s/.test(source[position] ?? "")) position += 1;
  };

  const parseExpression = (): number => {
    let value = parseTerm();
    while (true) {
      skipWhitespace();
      const operator = source[position];
      if (operator !== "+" && operator !== "-") return value;
      position += 1;
      const right = parseTerm();
      value = operator === "+" ? value + right : value - right;
      if (!Number.isFinite(value)) throw new ExpressionError("non-finite");
    }
  };

  const parseTerm = (): number => {
    let value = parseUnary();
    while (true) {
      skipWhitespace();
      const operator = source[position];
      if (operator !== "*" && operator !== "/") return value;
      position += 1;
      const right = parseUnary();
      if (operator === "/" && right === 0) {
        throw new ExpressionError("division-by-zero");
      }
      value = operator === "*" ? value * right : value / right;
      if (!Number.isFinite(value)) throw new ExpressionError("non-finite");
    }
  };

  const parseUnary = (): number => {
    skipWhitespace();
    const operator = source[position];
    if (operator === "+" || operator === "-") {
      position += 1;
      const value = parseUnary();
      return operator === "-" ? -value : value;
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    skipWhitespace();
    if (source[position] === "(") {
      position += 1;
      const value = parseExpression();
      skipWhitespace();
      if (source[position] !== ")") throw new ExpressionError("invalid");
      position += 1;
      return value;
    }

    const remaining = source.slice(position);
    const match = /^(?:\d+(?:\.\d*)?|\.\d+)/.exec(remaining);
    if (!match) throw new ExpressionError("invalid");
    position += match[0].length;
    const value = Number(match[0]);
    if (!Number.isFinite(value)) throw new ExpressionError("non-finite");
    return value;
  };

  try {
    const value = parseExpression();
    skipWhitespace();
    if (position !== source.length) throw new ExpressionError("invalid");
    if (!Number.isFinite(value)) return { status: "non-finite" };
    // Trim floating-point noise (for example, 0.1 + 0.2) while retaining
    // JavaScript's full practical numeric precision for monetary amounts.
    return { status: "valid", value: Number(value.toPrecision(15)) };
  } catch (error) {
    if (error instanceof ExpressionError) return { status: error.status };
    return { status: "invalid" };
  }
}
