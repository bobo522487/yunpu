import React, { useRef } from 'react';
import { cn } from '../../../lib/utils';

interface OtpCodeInputProps {
  value: string;
  onChange: (value: string) => void;
  onComplete?: (code: string) => void;
  disabled?: boolean;
  hasError?: boolean;
  length?: number;
  idPrefix?: string;
  /** `auth` 采用 NocoDB 认证页字段样式（ADR-0213）。 */
  tone?: 'default' | 'auth';
}

/**
 * 6 格独立数字验证码输入框：
 * - 支持整段粘贴（自动提取数字）
 * - 逐格自动跳焦、Backspace 回退、左右方向键移动
 * - 填满后触发 onComplete 自动提交
 */
export const OtpCodeInput: React.FC<OtpCodeInputProps> = ({
  value,
  onChange,
  onComplete,
  disabled = false,
  hasError = false,
  length = 6,
  idPrefix = 'otp',
  tone = 'default',
}) => {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length }, (_, idx) => value[idx] ?? '');

  const focusAt = (index: number) => {
    const clamped = Math.max(0, Math.min(length - 1, index));
    inputRefs.current[clamped]?.focus();
    inputRefs.current[clamped]?.select();
  };

  const commit = (nextDigits: string[]) => {
    const joined = nextDigits.join('').slice(0, length);
    onChange(joined);
    if (joined.length === length && !disabled) {
      onComplete?.(joined);
    }
  };

  const handleChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      const next = [...digits];
      next[index] = '';
      commit(next);
      return;
    }

    const next = [...digits];
    if (cleaned.length > 1) {
      for (let i = 0; i < cleaned.length && index + i < length; i++) {
        next[index + i] = cleaned[i];
      }
      commit(next);
      focusAt(Math.min(index + cleaned.length, length - 1));
      return;
    }

    next[index] = cleaned[0];
    commit(next);
    if (index < length - 1) {
      focusAt(index + 1);
    }
  };

  const handleKeyDown = (
    index: number,
    e: React.KeyboardEvent<HTMLInputElement>,
  ) => {
    if (e.key === 'Backspace') {
      if (digits[index]) {
        const next = [...digits];
        next[index] = '';
        commit(next);
        e.preventDefault();
      } else if (index > 0) {
        const next = [...digits];
        next[index - 1] = '';
        commit(next);
        focusAt(index - 1);
        e.preventDefault();
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      focusAt(index - 1);
    } else if (e.key === 'ArrowRight' && index < length - 1) {
      e.preventDefault();
      focusAt(index + 1);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '');
    if (!pasted) return;
    const next = Array.from({ length }, (_, idx) => pasted[idx] ?? '');
    commit(next);
    focusAt(Math.min(pasted.length, length - 1));
  };

  return (
    <div
      role="group"
      aria-label="6 位短信验证码"
      className="grid grid-cols-6 gap-2"
    >
      {digits.map((digit, idx) => (
        <input
          key={idx}
          id={`${idPrefix}-${idx}`}
          ref={(el) => {
            inputRefs.current[idx] = el;
          }}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={idx === 0 ? 'one-time-code' : 'off'}
          maxLength={length}
          disabled={disabled}
          value={digit}
          aria-label={`第 ${idx + 1} 位验证码`}
          onChange={(e) => handleChange(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          onPaste={handlePaste}
          onFocus={(e) => e.currentTarget.select()}
          className={cn(
            tone === 'auth'
              ? cn(
                  'yp-auth-otp-cell',
                  hasError && 'yp-auth-otp-cell--error',
                )
              : cn(
                  'h-12 w-full min-w-[44px] rounded-lg border bg-background text-center text-[18px] font-semibold tabular-nums text-foreground transition-all',
                  'focus-visible:outline-none focus-visible:border-ring focus-visible:shadow-[var(--shadow-field-focus)]',
                  'disabled:opacity-50 disabled:cursor-not-allowed',
                  hasError
                    ? 'border-destructive focus-visible:border-destructive focus-visible:shadow-[var(--shadow-field-focus-error)]'
                    : digit
                      ? 'border-primary/60'
                      : 'border-input',
                ),
          )}
        />
      ))}
    </div>
  );
};
