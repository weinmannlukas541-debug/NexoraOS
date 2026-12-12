import { useState } from 'react';
import { Delete } from 'lucide-react';

export function CalculatorApp() {
  const [display, setDisplay] = useState('0');
  const [prev, setPrev] = useState<number | null>(null);
  const [op, setOp] = useState<string | null>(null);
  const [resetNext, setResetNext] = useState(false);
  const [expression, setExpression] = useState('');

  function inputDigit(d: string) {
    if (resetNext) {
      setDisplay(d);
      setResetNext(false);
    } else {
      setDisplay((cur) => (cur === '0' ? d : cur.length < 14 ? cur + d : cur));
    }
  }

  function inputDot() {
    if (resetNext) {
      setDisplay('0.');
      setResetNext(false);
      return;
    }
    if (!display.includes('.')) {
      setDisplay((cur) => cur + '.');
    }
  }

  function clearAll() {
    setDisplay('0');
    setPrev(null);
    setOp(null);
    setResetNext(false);
    setExpression('');
  }

  function backspace() {
    if (resetNext) return;
    setDisplay((cur) => (cur.length <= 1 ? '0' : cur.slice(0, -1)));
  }

  function toggleSign() {
    const val = parseFloat(display);
    if (!Number.isFinite(val) || val === 0) return;
    setDisplay(String(val * -1));
  }

  function percent() {
    const val = parseFloat(display);
    if (!Number.isFinite(val)) return;
    setDisplay(String(Number((val / 100).toFixed(10))));
  }

  function compute(a: number, b: number, operator: string): number {
    if (operator === '+') return a + b;
    if (operator === '-') return a - b;
    if (operator === '*') return a * b;
    if (operator === '/') return b === 0 ? 0 : a / b;
    return b;
  }

  function chooseOp(nextOp: string) {
    const curVal = parseFloat(display);
    if (prev !== null && op && !resetNext) {
      const res = Number(compute(prev, curVal, op).toFixed(10));
      setPrev(res);
      setDisplay(String(res));
      setExpression(`${res} ${nextOp === '*' ? '×' : nextOp === '/' ? '÷' : nextOp}`);
    } else {
      setPrev(curVal);
      setExpression(`${curVal} ${nextOp === '*' ? '×' : nextOp === '/' ? '÷' : nextOp}`);
    }
    setOp(nextOp);
    setResetNext(true);
  }

  function equals() {
    if (prev === null || !op) return;
    const curVal = parseFloat(display);
    const res = Number(compute(prev, curVal, op).toFixed(10));
    setExpression(`${prev} ${op === '*' ? '×' : op === '/' ? '÷' : op} ${curVal} =`);
    setDisplay(String(res));
    setPrev(null);
    setOp(null);
    setResetNext(true);
  }

  const formattedDisplay = display.replace('.', ',');

  return (
    <div className="h-full w-full bg-zinc-950 text-white flex items-center justify-center p-4 pb-20">
      <div className="w-full max-w-sm rounded-[36px] bg-zinc-900 border border-zinc-800 p-5 sm:p-6 shadow-2xl space-y-5">
        <div className="text-right space-y-1 px-2 pt-2">
          <div className="text-xs font-mono-num text-zinc-400 h-5 truncate">
            {expression}
          </div>
          <div className="text-5xl font-light font-mono-num tracking-tight truncate">
            {formattedDisplay}
          </div>
        </div>

        <div className="grid grid-cols-4 gap-3">
          <button
            type="button"
            onClick={clearAll}
            className="h-15 rounded-full bg-zinc-400 hover:bg-zinc-300 text-zinc-950 font-semibold text-xl cursor-pointer"
          >
            AC
          </button>
          <button
            type="button"
            onClick={toggleSign}
            className="h-15 rounded-full bg-zinc-400 hover:bg-zinc-300 text-zinc-950 font-semibold text-xl cursor-pointer"
          >
            +/-
          </button>
          <button
            type="button"
            onClick={percent}
            className="h-15 rounded-full bg-zinc-400 hover:bg-zinc-300 text-zinc-950 font-semibold text-xl cursor-pointer"
          >
            %
          </button>
          <button
            type="button"
            onClick={() => chooseOp('/')}
            className={`h-15 rounded-full font-semibold text-2xl cursor-pointer ${
              op === '/' ? 'bg-white text-amber-500' : 'bg-amber-500 hover:bg-amber-400 text-white'
            }`}
          >
            ÷
          </button>

          {['7', '8', '9'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => inputDigit(d)}
              className="h-15 rounded-full bg-zinc-800 hover:bg-zinc-700 text-2xl font-medium font-mono-num cursor-pointer"
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            onClick={() => chooseOp('*')}
            className={`h-15 rounded-full font-semibold text-2xl cursor-pointer ${
              op === '*' ? 'bg-white text-amber-500' : 'bg-amber-500 hover:bg-amber-400 text-white'
            }`}
          >
            ×
          </button>

          {['4', '5', '6'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => inputDigit(d)}
              className="h-15 rounded-full bg-zinc-800 hover:bg-zinc-700 text-2xl font-medium font-mono-num cursor-pointer"
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            onClick={() => chooseOp('-')}
            className={`h-15 rounded-full font-semibold text-2xl cursor-pointer ${
              op === '-' ? 'bg-white text-amber-500' : 'bg-amber-500 hover:bg-amber-400 text-white'
            }`}
          >
            −
          </button>

          {['1', '2', '3'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => inputDigit(d)}
              className="h-15 rounded-full bg-zinc-800 hover:bg-zinc-700 text-2xl font-medium font-mono-num cursor-pointer"
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            onClick={() => chooseOp('+')}
            className={`h-15 rounded-full font-semibold text-2xl cursor-pointer ${
              op === '+' ? 'bg-white text-amber-500' : 'bg-amber-500 hover:bg-amber-400 text-white'
            }`}
          >
            +
          </button>

          <button
            type="button"
            onClick={backspace}
            title="Rückschritt"
            className="h-15 rounded-full bg-zinc-800 hover:bg-zinc-700 flex items-center justify-center cursor-pointer"
          >
            <Delete className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => inputDigit('0')}
            className="h-15 rounded-full bg-zinc-800 hover:bg-zinc-700 text-2xl font-medium font-mono-num cursor-pointer"
          >
            0
          </button>
          <button
            type="button"
            onClick={inputDot}
            className="h-15 rounded-full bg-zinc-800 hover:bg-zinc-700 text-2xl font-medium cursor-pointer"
          >
            ,
          </button>
          <button
            type="button"
            onClick={equals}
            className="h-15 rounded-full bg-amber-500 hover:bg-amber-400 text-white font-semibold text-2xl cursor-pointer"
          >
            =
          </button>
        </div>
      </div>
    </div>
  );
}
