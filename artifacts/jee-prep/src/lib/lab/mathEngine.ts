/**
 * Safe Mathematical Expression Engine (Zero eval / Function).
 * Includes:
 * - Tokenizer & recursive-descent parser (implicit multiplication, standard precedence)
 * - Safe AST evaluator
 * - Symbolic differentiator with algebraic simplification & formatting
 * - Numerical 1st/2nd derivatives, composite Simpson integration
 * - Root, critical point, inflection point & intersection finders
 * - Elementary symbolic antiderivative matcher
 */

export type MathNode =
  | { type: "number"; value: number }
  | { type: "var"; name: string }
  | { type: "unary"; op: "-" | "+"; arg: MathNode }
  | { type: "binary"; op: "+" | "-" | "*" | "/" | "^"; left: MathNode; right: MathNode }
  | { type: "call"; fn: string; arg: MathNode };

type Token =
  | { kind: "num"; value: number }
  | { kind: "ident"; value: string }
  | { kind: "op"; value: string }
  | { kind: "lparen" }
  | { kind: "rparen" };

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
};

const FUNCTIONS = new Set([
  "sin", "cos", "tan", "cot", "sec", "csc",
  "asin", "acos", "atan",
  "sinh", "cosh", "tanh",
  "ln", "log", "log10", "log2",
  "sqrt", "cbrt", "abs", "exp", "floor", "ceil", "round", "sign",
]);

export interface ParseResult {
  ok: true;
  ast: MathNode;
}
export interface ParseError {
  ok: false;
  error: string;
}

function tokenize(raw: string): Token[] {
  const s = raw
    .replace(/\u2212/g, "-")
    .replace(/\u00d7/g, "*")
    .replace(/\u00f7/g, "/")
    .replace(/\u03c0/g, "pi")
    .trim();

  const tokens: Token[] = [];
  let i = 0;

  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let start = i;
      let dotCount = 0;
      while (i < s.length && /[0-9.]/.test(s[i])) {
        if (s[i] === ".") dotCount++;
        if (dotCount > 1) throw new Error(`Invalid number near position ${i + 1}`);
        i++;
      }
      // Scientific notation e.g. 1e-3
      if (i < s.length && (s[i] === "e" || s[i] === "E")) {
        const next = s[i + 1];
        if (next && /[0-9+-]/.test(next)) {
          i++;
          if (s[i] === "+" || s[i] === "-") i++;
          while (i < s.length && /[0-9]/.test(s[i])) i++;
        }
      }
      const val = Number(s.slice(start, i));
      if (!Number.isFinite(val)) throw new Error(`Invalid number "${s.slice(start, i)}"`);
      tokens.push({ kind: "num", value: val });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let start = i;
      while (i < s.length && /[a-zA-Z0-9_]/.test(s[i])) i++;
      const ident = s.slice(start, i).toLowerCase();
      tokens.push({ kind: "ident", value: ident });
      continue;
    }
    if (ch === "(") {
      tokens.push({ kind: "lparen" });
      i++;
      continue;
    }
    if (ch === ")") {
      tokens.push({ kind: "rparen" });
      i++;
      continue;
    }
    if ("+-*/^".includes(ch)) {
      tokens.push({ kind: "op", value: ch });
      i++;
      continue;
    }
    throw new Error(`Unexpected character "${ch}" at position ${i + 1}`);
  }

  // Insert implicit multiplication tokens (e.g. 2x, 3sin(x), (x+1)(x-1), x(x+1), pi x)
  const out: Token[] = [];
  for (let idx = 0; idx < tokens.length; idx++) {
    const cur = tokens[idx];
    if (out.length > 0) {
      const prev = out[out.length - 1];
      const prevEndsValue =
        prev.kind === "num" ||
        prev.kind === "rparen" ||
        (prev.kind === "ident" && !FUNCTIONS.has(prev.value));
      const curStartsValue =
        cur.kind === "num" || cur.kind === "lparen" || cur.kind === "ident";
      if (prevEndsValue && curStartsValue) {
        out.push({ kind: "op", value: "*" });
      }
    }
    out.push(cur);
  }
  return out;
}

export function parseExpression(input: string): ParseResult | ParseError {
  if (!input || !input.trim()) {
    return { ok: false, error: "Expression cannot be empty." };
  }
  let tokens: Token[];
  try {
    tokens = tokenize(input);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Invalid syntax." };
  }
  if (tokens.length === 0) {
    return { ok: false, error: "Expression cannot be empty." };
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseAddSub(): MathNode {
    let left = parseMulDiv();
    while (peek()?.kind === "op" && ((peek() as any).value === "+" || (peek() as any).value === "-")) {
      const op = (consume() as { kind: "op"; value: "+" | "-" }).value;
      const right = parseMulDiv();
      left = { type: "binary", op, left, right };
    }
    return left;
  }

  function parseMulDiv(): MathNode {
    let left = parseUnary();
    while (peek()?.kind === "op" && ((peek() as any).value === "*" || (peek() as any).value === "/")) {
      const op = (consume() as { kind: "op"; value: "*" | "/" }).value;
      const right = parseUnary();
      left = { type: "binary", op, left, right };
    }
    return left;
  }

  function parseUnary(): MathNode {
    if (peek()?.kind === "op" && ((peek() as any).value === "+" || (peek() as any).value === "-")) {
      const op = (consume() as { kind: "op"; value: "+" | "-" }).value;
      const arg = parseUnary();
      return op === "+" ? arg : { type: "unary", op: "-", arg };
    }
    return parsePower();
  }

  function parsePower(): MathNode {
    const base = parsePrimary();
    if (peek()?.kind === "op" && (peek() as any).value === "^") {
      consume();
      const exp = parseUnary();
      return { type: "binary", op: "^", left: base, right: exp };
    }
    return base;
  }

  function parsePrimary(): MathNode {
    const tok = peek();
    if (!tok) throw new Error("Unexpected end of expression.");

    if (tok.kind === "num") {
      consume();
      return { type: "number", value: tok.value };
    }

    if (tok.kind === "lparen") {
      consume();
      const expr = parseAddSub();
      if (peek()?.kind !== "rparen") {
        throw new Error('Missing closing parenthesis ")".');
      }
      consume();
      return expr;
    }

    if (tok.kind === "ident") {
      consume();
      if (FUNCTIONS.has(tok.value)) {
        if (peek()?.kind !== "lparen") {
          throw new Error(`Function "${tok.value}" requires parentheses, e.g. ${tok.value}(x).`);
        }
        consume();
        const arg = parseAddSub();
        if (peek()?.kind !== "rparen") {
          throw new Error(`Missing closing parenthesis for ${tok.value}(...).`);
        }
        consume();
        return { type: "call", fn: tok.value, arg };
      }
      if (tok.value in CONSTANTS) {
        return { type: "number", value: CONSTANTS[tok.value] };
      }
      if (tok.value === "x") {
        return { type: "var", name: "x" };
      }
      throw new Error(`Unknown identifier "${tok.value}". Use x, pi, e, or supported functions.`);
    }

    throw new Error(`Unexpected token "${tok.kind === "op" ? tok.value : tok.kind}".`);
  }

  try {
    const ast = parseAddSub();
    if (pos < tokens.length) {
      throw new Error("Unexpected trailing characters in expression.");
    }
    return { ok: true, ast: simplifyAst(ast) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Failed to parse expression." };
  }
}

export function evaluateAst(node: MathNode, x: number): number {
  switch (node.type) {
    case "number":
      return node.value;
    case "var":
      return x;
    case "unary":
      return node.op === "-" ? -evaluateAst(node.arg, x) : evaluateAst(node.arg, x);
    case "binary": {
      const l = evaluateAst(node.left, x);
      const r = evaluateAst(node.right, x);
      if (!Number.isFinite(l) || !Number.isFinite(r)) return NaN;
      switch (node.op) {
        case "+": return l + r;
        case "-": return l - r;
        case "*": return l * r;
        case "/": return Math.abs(r) < 1e-14 ? NaN : l / r;
        case "^": {
          const val = Math.pow(l, r);
          return Number.isFinite(val) ? val : NaN;
        }
      }
    }
    case "call": {
      const a = evaluateAst(node.arg, x);
      if (!Number.isFinite(a)) return NaN;
      switch (node.fn) {
        case "sin": return Math.sin(a);
        case "cos": return Math.cos(a);
        case "tan": return Math.abs(Math.cos(a)) < 1e-10 ? NaN : Math.tan(a);
        case "cot": return Math.abs(Math.sin(a)) < 1e-10 ? NaN : Math.cos(a) / Math.sin(a);
        case "sec": return Math.abs(Math.cos(a)) < 1e-10 ? NaN : 1 / Math.cos(a);
        case "csc": return Math.abs(Math.sin(a)) < 1e-10 ? NaN : 1 / Math.sin(a);
        case "asin": return Math.asin(a);
        case "acos": return Math.acos(a);
        case "atan": return Math.atan(a);
        case "sinh": return Math.sinh(a);
        case "cosh": return Math.cosh(a);
        case "tanh": return Math.tanh(a);
        case "ln": return a <= 0 ? NaN : Math.log(a);
        case "log":
        case "log10": return a <= 0 ? NaN : Math.log10(a);
        case "log2": return a <= 0 ? NaN : Math.log2(a);
        case "sqrt": return a < 0 ? NaN : Math.sqrt(a);
        case "cbrt": return Math.cbrt(a);
        case "abs": return Math.abs(a);
        case "exp": return Math.exp(a);
        case "floor": return Math.floor(a);
        case "ceil": return Math.ceil(a);
        case "round": return Math.round(a);
        case "sign": return Math.sign(a);
        default: return NaN;
      }
    }
  }
}

export function compileExpression(input: string): {
  ok: boolean;
  error?: string;
  ast?: MathNode;
  fn?: (x: number) => number;
} {
  const res = parseExpression(input);
  if (!res.ok) return { ok: false, error: res.error };
  return {
    ok: true,
    ast: res.ast,
    fn: (x: number) => evaluateAst(res.ast, x),
  };
}

function isZero(n: MathNode): boolean {
  return n.type === "number" && Math.abs(n.value) < 1e-14;
}
function isOne(n: MathNode): boolean {
  return n.type === "number" && Math.abs(n.value - 1) < 1e-14;
}
function containsVar(n: MathNode): boolean {
  switch (n.type) {
    case "number": return false;
    case "var": return true;
    case "unary": return containsVar(n.arg);
    case "binary": return containsVar(n.left) || containsVar(n.right);
    case "call": return containsVar(n.arg);
  }
}

export function simplifyAst(node: MathNode): MathNode {
  if (node.type === "number" || node.type === "var") return node;
  if (node.type === "unary") {
    const arg = simplifyAst(node.arg);
    if (node.op === "+") return arg;
    if (arg.type === "number") return { type: "number", value: -arg.value };
    if (arg.type === "unary" && arg.op === "-") return arg.arg;
    return { type: "unary", op: "-", arg };
  }
  if (node.type === "call") {
    const arg = simplifyAst(node.arg);
    if (arg.type === "number") {
      const val = evaluateAst({ type: "call", fn: node.fn, arg }, 0);
      if (Number.isFinite(val)) return { type: "number", value: val };
    }
    return { type: "call", fn: node.fn, arg };
  }
  const left = simplifyAst(node.left);
  const right = simplifyAst(node.right);
  if (left.type === "number" && right.type === "number") {
    const val = evaluateAst({ type: "binary", op: node.op, left, right }, 0);
    if (Number.isFinite(val)) return { type: "number", value: val };
  }
  switch (node.op) {
    case "+":
      if (isZero(left)) return right;
      if (isZero(right)) return left;
      break;
    case "-":
      if (isZero(right)) return left;
      if (isZero(left)) return simplifyAst({ type: "unary", op: "-", arg: right });
      break;
    case "*":
      if (isZero(left) || isZero(right)) return { type: "number", value: 0 };
      if (isOne(left)) return right;
      if (isOne(right)) return left;
      if (left.type === "number" && left.value === -1) return simplifyAst({ type: "unary", op: "-", arg: right });
      if (right.type === "number" && right.value === -1) return simplifyAst({ type: "unary", op: "-", arg: left });
      break;
    case "/":
      if (isZero(left)) return { type: "number", value: 0 };
      if (isOne(right)) return left;
      break;
    case "^":
      if (isZero(right)) return { type: "number", value: 1 };
      if (isOne(right)) return left;
      if (isZero(left)) return { type: "number", value: 0 };
      if (isOne(left)) return { type: "number", value: 1 };
      break;
  }
  return { type: "binary", op: node.op, left, right };
}

/**
 * Returns symbolic derivative AST, or null if function lacks an elementary closed-form rule (e.g. floor).
 */
export function differentiateAst(node: MathNode): MathNode | null {
  const zero: MathNode = { type: "number", value: 0 };
  const one: MathNode = { type: "number", value: 1 };

  switch (node.type) {
    case "number":
      return zero;
    case "var":
      return one;
    case "unary": {
      const da = differentiateAst(node.arg);
      if (!da) return null;
      return simplifyAst({ type: "unary", op: node.op, arg: da });
    }
    case "binary": {
      const u = node.left;
      const v = node.right;
      const du = differentiateAst(u);
      const dv = differentiateAst(v);
      switch (node.op) {
        case "+":
        case "-":
          if (!du || !dv) return null;
          return simplifyAst({ type: "binary", op: node.op, left: du, right: dv });
        case "*":
          if (!du || !dv) return null;
          return simplifyAst({
            type: "binary",
            op: "+",
            left: { type: "binary", op: "*", left: du, right: v },
            right: { type: "binary", op: "*", left: u, right: dv },
          });
        case "/":
          if (!du || !dv) return null;
          return simplifyAst({
            type: "binary",
            op: "/",
            left: {
              type: "binary",
              op: "-",
              left: { type: "binary", op: "*", left: du, right: v },
              right: { type: "binary", op: "*", left: u, right: dv },
            },
            right: { type: "binary", op: "^", left: v, right: { type: "number", value: 2 } },
          });
        case "^": {
          const uHas = containsVar(u);
          const vHas = containsVar(v);
          if (!uHas && !vHas) return zero;
          if (uHas && !vHas) {
            if (!du) return null;
            return simplifyAst({
              type: "binary",
              op: "*",
              left: {
                type: "binary",
                op: "*",
                left: v,
                right: {
                  type: "binary",
                  op: "^",
                  left: u,
                  right: simplifyAst({ type: "binary", op: "-", left: v, right: one }),
                },
              },
              right: du,
            });
          }
          if (!uHas && vHas) {
            if (!dv) return null;
            return simplifyAst({
              type: "binary",
              op: "*",
              left: {
                type: "binary",
                op: "*",
                left: node,
                right: { type: "call", fn: "ln", arg: u },
              },
              right: dv,
            });
          }
          // u(x)^v(x) = u^v * (v'*ln(u) + v*u'/u)
          if (!du || !dv) return null;
          return simplifyAst({
            type: "binary",
            op: "*",
            left: node,
            right: {
              type: "binary",
              op: "+",
              left: { type: "binary", op: "*", left: dv, right: { type: "call", fn: "ln", arg: u } },
              right: {
                type: "binary",
                op: "/",
                left: { type: "binary", op: "*", left: v, right: du },
                right: u,
              },
            },
          });
        }
      }
    }
    case "call": {
      const u = node.arg;
      const du = differentiateAst(u);
      if (!du) return null;
      const chain = (outer: MathNode) =>
        simplifyAst({ type: "binary", op: "*", left: outer, right: du });

      switch (node.fn) {
        case "sin": return chain({ type: "call", fn: "cos", arg: u });
        case "cos": return chain({ type: "unary", op: "-", arg: { type: "call", fn: "sin", arg: u } });
        case "tan": return chain({ type: "binary", op: "^", left: { type: "call", fn: "sec", arg: u }, right: { type: "number", value: 2 } });
        case "cot": return chain({ type: "unary", op: "-", arg: { type: "binary", op: "^", left: { type: "call", fn: "csc", arg: u }, right: { type: "number", value: 2 } } });
        case "sec": return chain({ type: "binary", op: "*", left: { type: "call", fn: "sec", arg: u }, right: { type: "call", fn: "tan", arg: u } });
        case "csc": return chain({ type: "unary", op: "-", arg: { type: "binary", op: "*", left: { type: "call", fn: "csc", arg: u }, right: { type: "call", fn: "cot", arg: u } } });
        case "asin": return chain({ type: "binary", op: "/", left: one, right: { type: "call", fn: "sqrt", arg: { type: "binary", op: "-", left: one, right: { type: "binary", op: "^", left: u, right: { type: "number", value: 2 } } } } });
        case "acos": return chain({ type: "binary", op: "/", left: { type: "number", value: -1 }, right: { type: "call", fn: "sqrt", arg: { type: "binary", op: "-", left: one, right: { type: "binary", op: "^", left: u, right: { type: "number", value: 2 } } } } });
        case "atan": return chain({ type: "binary", op: "/", left: one, right: { type: "binary", op: "+", left: one, right: { type: "binary", op: "^", left: u, right: { type: "number", value: 2 } } } });
        case "sinh": return chain({ type: "call", fn: "cosh", arg: u });
        case "cosh": return chain({ type: "call", fn: "sinh", arg: u });
        case "tanh": return chain({ type: "binary", op: "/", left: one, right: { type: "binary", op: "^", left: { type: "call", fn: "cosh", arg: u }, right: { type: "number", value: 2 } } });
        case "ln": return chain({ type: "binary", op: "/", left: one, right: u });
        case "log":
        case "log10": return chain({ type: "binary", op: "/", left: one, right: { type: "binary", op: "*", left: u, right: { type: "number", value: Math.LN10 } } });
        case "log2": return chain({ type: "binary", op: "/", left: one, right: { type: "binary", op: "*", left: u, right: { type: "number", value: Math.LN2 } } });
        case "exp": return chain({ type: "call", fn: "exp", arg: u });
        case "sqrt": return chain({ type: "binary", op: "/", left: one, right: { type: "binary", op: "*", left: { type: "number", value: 2 }, right: { type: "call", fn: "sqrt", arg: u } } });
        case "cbrt": return chain({ type: "binary", op: "/", left: one, right: { type: "binary", op: "*", left: { type: "number", value: 3 }, right: { type: "binary", op: "^", left: u, right: { type: "number", value: 2 / 3 } } } });
        case "abs": return chain({ type: "binary", op: "/", left: u, right: { type: "call", fn: "abs", arg: u } });
        default: return null;
      }
    }
  }
}

function prec(n: MathNode): number {
  if (n.type === "binary") {
    if (n.op === "+" || n.op === "-") return 1;
    if (n.op === "*" || n.op === "/") return 2;
    if (n.op === "^") return 4;
  }
  if (n.type === "unary") return 3;
  return 5;
}

export function formatAst(node: MathNode): string {
  switch (node.type) {
    case "number": {
      if (Math.abs(node.value - Math.PI) < 1e-12) return "π";
      if (Math.abs(node.value - Math.E) < 1e-12) return "e";
      const r = Number(node.value.toFixed(4));
      return String(r);
    }
    case "var":
      return node.name;
    case "unary": {
      const inner = formatAst(node.arg);
      const wrap = prec(node.arg) < 3;
      return `${node.op}${wrap ? `(${inner})` : inner}`;
    }
    case "call":
      return `${node.fn}(${formatAst(node.arg)})`;
    case "binary": {
      const p = prec(node);
      const lp = prec(node.left);
      const rp = prec(node.right);
      const l = lp < p || (node.op === "^" && lp === p) ? `(${formatAst(node.left)})` : formatAst(node.left);
      const r =
        rp < p || ((node.op === "-" || node.op === "/") && rp === p)
          ? `(${formatAst(node.right)})`
          : formatAst(node.right);
      if (node.op === "^") return `${l}^${r}`;
      return `${l} ${node.op} ${r}`;
    }
  }
}

export function numericalDerivative(fn: (x: number) => number, x: number, h = 1e-5): number {
  const f1 = fn(x + h);
  const f2 = fn(x - h);
  if (!Number.isFinite(f1) || !Number.isFinite(f2)) return NaN;
  return (f1 - f2) / (2 * h);
}

export function numericalSecondDerivative(fn: (x: number) => number, x: number, h = 1e-4): number {
  const f1 = fn(x + h);
  const f0 = fn(x);
  const f2 = fn(x - h);
  if (!Number.isFinite(f1) || !Number.isFinite(f0) || !Number.isFinite(f2)) return NaN;
  return (f1 - 2 * f0 + f2) / (h * h);
}

/**
 * Composite Simpson's rule for definite integral ∫_a^b f(x) dx.
 */
export function simpsonIntegral(
  fn: (x: number) => number,
  a: number,
  b: number,
  subintervals = 400
): { value: number; valid: boolean; warning?: string } {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return { value: NaN, valid: false, warning: "Invalid limits." };
  if (Math.abs(b - a) < 1e-12) return { value: 0, valid: true };

  const sign = b < a ? -1 : 1;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const n = subintervals % 2 === 0 ? subintervals : subintervals + 1;
  const h = (hi - lo) / n;

  let sum = 0;
  let badSamples = 0;
  for (let i = 0; i <= n; i++) {
    const x = lo + i * h;
    let y = fn(x);
    if (!Number.isFinite(y)) {
      // Nudge slightly for removable discontinuities like sin(x)/x at x=0
      const left = fn(x - h * 1e-3);
      const right = fn(x + h * 1e-3);
      if (Number.isFinite(left) && Number.isFinite(right)) {
        y = (left + right) / 2;
      } else {
        badSamples++;
        continue;
      }
    }
    const weight = i === 0 || i === n ? 1 : i % 2 === 1 ? 4 : 2;
    sum += weight * y;
  }

  if (badSamples > n * 0.25) {
    return { value: NaN, valid: false, warning: "Function undefined or singular on too much of [a, b]." };
  }
  const value = sign * (h / 3) * sum;
  return {
    value,
    valid: Number.isFinite(value),
    warning: badSamples > 0 ? "Numerical approximation skips singular/undefined points." : undefined,
  };
}

/**
 * Elementary antiderivative hint for common functions. Returns null if numerical only.
 */
export function tryAntiderivative(raw: string): string | null {
  const s = raw.replace(/\s+/g, "").toLowerCase();
  const table: Record<string, string> = {
    "x": "x²/2 + C",
    "x^2": "x³/3 + C",
    "x^3": "x⁴/4 + C",
    "x^4": "x⁵/5 + C",
    "x^3-3x": "x⁴/4 - (3/2)x² + C",
    "x^3-3*x": "x⁴/4 - (3/2)x² + C",
    "sin(x)": "-cos(x) + C",
    "cos(x)": "sin(x) + C",
    "e^x": "e^x + C",
    "exp(x)": "e^x + C",
    "1/x": "ln|x| + C",
    "ln(x)": "x·ln(x) - x + C",
    "tan(x)": "-ln|cos(x)| + C",
    "sec(x)^2": "tan(x) + C",
    "sqrt(x)": "(2/3)x^(3/2) + C",
    "sin(x)/x": "Si(x) + C (non-elementary)",
  };
  if (table[s]) return table[s];
  // Pure monomial c*x^n
  const mono = s.match(/^([+-]?\d*\.?\d*)\*?x(?:\^([+-]?\d+))?$/);
  if (mono) {
    const cStr = mono[1];
    const c = cStr === "" || cStr === "+" ? 1 : cStr === "-" ? -1 : Number(cStr);
    const p = mono[2] ? Number(mono[2]) : 1;
    if (p === -1) return `${c === 1 ? "" : c}ln|x| + C`;
    const newP = p + 1;
    const coeff = Number((c / newP).toFixed(4));
    return `${coeff}x^${newP} + C`;
  }
  return null;
}

function bisectRoot(fn: (x: number) => number, a: number, b: number, iter = 36): number | null {
  let lo = a;
  let hi = b;
  let flo = fn(lo);
  let fhi = fn(hi);
  if (!Number.isFinite(flo) || !Number.isFinite(fhi)) return null;
  if (Math.abs(flo) < 1e-10) return lo;
  if (Math.abs(fhi) < 1e-10) return hi;
  if (flo * fhi > 0) return null;

  for (let i = 0; i < iter; i++) {
    const mid = (lo + hi) / 2;
    const fmid = fn(mid);
    if (!Number.isFinite(fmid)) return null;
    if (Math.abs(fmid) < 1e-10) return mid;
    if (flo * fmid <= 0) {
      hi = mid;
      fhi = fmid;
    } else {
      lo = mid;
      flo = fmid;
    }
  }
  const root = (lo + hi) / 2;
  return Math.abs(fn(root)) < 1e-2 ? root : null;
}

export function findRoots(fn: (x: number) => number, xMin: number, xMax: number, samples = 320): number[] {
  const roots: number[] = [];
  const step = (xMax - xMin) / samples;
  let prevX = xMin;
  let prevY = fn(prevX);

  for (let i = 1; i <= samples; i++) {
    const x = xMin + i * step;
    const y = fn(x);
    if (Number.isFinite(prevY) && Number.isFinite(y)) {
      if (Math.abs(y) < 1e-8) {
        roots.push(x);
      } else if (prevY * y < 0 && Math.abs(prevY - y) < 1e4) {
        const r = bisectRoot(fn, prevX, x);
        if (r !== null && Math.abs(fn(r)) < 0.05) roots.push(r);
      }
    }
    prevX = x;
    prevY = y;
  }

  return dedupeSorted(roots, Math.max(1e-3, (xMax - xMin) * 0.005));
}

export interface CriticalPoint {
  x: number;
  y: number;
  kind: "local_max" | "local_min" | "saddle";
}

export function findCriticalPoints(
  fn: (x: number) => number,
  dfn: (x: number) => number,
  xMin: number,
  xMax: number
): CriticalPoint[] {
  const xs = findRoots(dfn, xMin, xMax, 300);
  const out: CriticalPoint[] = [];
  for (const x of xs) {
    const y = fn(x);
    if (!Number.isFinite(y)) continue;
    const h = Math.max(1e-4, (xMax - xMin) * 1e-4);
    const leftSlope = dfn(x - h);
    const rightSlope = dfn(x + h);
    if (!Number.isFinite(leftSlope) || !Number.isFinite(rightSlope)) continue;
    let kind: CriticalPoint["kind"] = "saddle";
    if (leftSlope > 0 && rightSlope < 0) kind = "local_max";
    else if (leftSlope < 0 && rightSlope > 0) kind = "local_min";
    out.push({ x, y, kind });
  }
  return out;
}

export function findInflectionPoints(
  fn: (x: number) => number,
  d2fn: (x: number) => number,
  xMin: number,
  xMax: number
): Array<{ x: number; y: number }> {
  const xs = findRoots(d2fn, xMin, xMax, 260);
  return xs
    .map((x) => ({ x, y: fn(x) }))
    .filter((pt) => Number.isFinite(pt.y));
}

export function findIntersections(
  f1: (x: number) => number,
  f2: (x: number) => number,
  xMin: number,
  xMax: number
): Array<{ x: number; y: number }> {
  const xs = findRoots((x) => f1(x) - f2(x), xMin, xMax, 300);
  return xs
    .map((x) => ({ x, y: f1(x) }))
    .filter((pt) => Number.isFinite(pt.y) && Math.abs(pt.y - f2(xApprox(pt.x))) < 0.05);
}

function xApprox(x: number) {
  return x;
}

export function analyzeIntervals(
  dfn: (x: number) => number,
  xMin: number,
  xMax: number,
  samples = 160
): { increasing: Array<[number, number]>; decreasing: Array<[number, number]> } {
  const step = (xMax - xMin) / samples;
  const increasing: Array<[number, number]> = [];
  const decreasing: Array<[number, number]> = [];

  let mode: "inc" | "dec" | "none" = "none";
  let start = xMin;

  for (let i = 0; i <= samples; i++) {
    const x = xMin + i * step;
    const d = dfn(x);
    const nextMode: "inc" | "dec" | "none" =
      !Number.isFinite(d) || Math.abs(d) < 1e-4 ? "none" : d > 0 ? "inc" : "dec";

    if (nextMode !== mode) {
      if (mode === "inc" && x - step > start) increasing.push([start, x - step]);
      if (mode === "dec" && x - step > start) decreasing.push([start, x - step]);
      mode = nextMode;
      start = x;
    }
  }
  if (mode === "inc" && xMax > start) increasing.push([start, xMax]);
  if (mode === "dec" && xMax > start) decreasing.push([start, xMax]);

  return { increasing, decreasing };
}

function dedupeSorted(vals: number[], eps: number): number[] {
  const sorted = [...vals].sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of sorted) {
    if (out.length === 0 || Math.abs(v - out[out.length - 1]) > eps) {
      out.push(v);
    }
  }
  return out;
}
