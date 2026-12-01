import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { Select, type SelectOption } from './Select';

const ALL = '';

const TYPES: readonly SelectOption[] = [
  { value: ALL, label: '所有類型' },
  { value: 'requirement', label: '需求' },
  { value: 'change_request', label: '需求變更單' },
  { value: 'task', label: '任務' },
];

/** 受控的多選（和真的呼叫端一樣）：點選項是只選它（「所有類型」是清空），方框是勾上或取消。 */
function renderMultiple(initial: readonly string[] = []) {
  const user = userEvent.setup();
  function Harness() {
    const [chosen, setChosen] = useState(initial);
    return (
      <Select
        aria-label="類型"
        value=""
        multiple={{
          values: chosen,
          noneValue: ALL,
          onToggle: (value) => {
            setChosen((current) => (current.includes(value) ? current.filter((key) => key !== value) : [...current, value]));
          },
        }}
        options={TYPES}
        onChange={(value) => {
          setChosen(value === ALL ? [] : [value]);
        }}
      />
    );
  }
  render(<Harness />);
  return { user, button: screen.getByRole('combobox', { name: '類型' }) };
}

/** 選項右邊的方框（勾上或取消的點擊區）。 */
function boxOf(option: HTMLElement): HTMLElement {
  const box = option.querySelector<HTMLElement>('[data-toggle]');
  if (box === null) throw new Error('這個選項沒有方框');
  return box;
}

describe('Select：多選', () => {
  it('點方框是勾上，清單留著可以接著勾；清單標成多選，選到的都是 aria-selected', async () => {
    // Arrange
    const { user, button } = renderMultiple();
    await user.click(button);
    const list = screen.getByRole('listbox', { name: '類型' });

    // Act
    await user.click(boxOf(within(list).getByRole('option', { name: '需求' })));
    await user.click(boxOf(within(list).getByRole('option', { name: '需求變更單' })));

    // Assert
    expect(screen.getByRole('listbox', { name: '類型' })).toHaveAttribute('aria-multiselectable', 'true');
    expect(within(list).getByRole('option', { name: '需求' })).toHaveAttribute('aria-selected', 'true');
    expect(within(list).getByRole('option', { name: '需求變更單' })).toHaveAttribute('aria-selected', 'true');
    expect(within(list).getByRole('option', { name: '所有類型' })).toHaveAttribute('aria-selected', 'false');
    expect(button).toHaveTextContent('需求、需求變更單');
  });

  it('點選項是只選這一個並關上：選了好幾個時，點其中一個收成只剩它', async () => {
    // Arrange
    const { user, button } = renderMultiple(['requirement', 'task']);
    await user.click(button);

    // Act
    await user.click(screen.getByRole('option', { name: '需求' }));

    // Assert
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(button).toHaveTextContent(/^需求$/);
  });

  it('再點一次方框取消；全部取消之後打勾的是「所有類型」，它沒有方框', async () => {
    // Arrange
    const { user, button } = renderMultiple(['requirement']);
    await user.click(button);
    const list = screen.getByRole('listbox', { name: '類型' });

    // Act
    await user.click(boxOf(within(list).getByRole('option', { name: '需求' })));

    // Assert
    const all = within(list).getByRole('option', { name: '所有類型' });
    expect(all).toHaveAttribute('aria-selected', 'true');
    expect(all.querySelector('[data-toggle]')).toBeNull();
    expect(button).toHaveTextContent('所有類型');
  });

  it('Ctrl＋點選項和點方框一樣是勾上', async () => {
    // Arrange
    const { user, button } = renderMultiple(['requirement']);
    await user.click(button);

    // Act
    await user.keyboard('{Control>}');
    await user.click(screen.getByRole('option', { name: '任務' }));
    await user.keyboard('{/Control}');

    // Assert
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(button).toHaveTextContent('需求、任務');
  });

  it('鍵盤：空白鍵與 Ctrl＋Enter 勾上反白的那個、清單留著；Enter 是只選它並關上', async () => {
    // Arrange
    const { user, button } = renderMultiple();
    button.focus();

    // Act
    await user.keyboard('{Enter}{ArrowDown} {ArrowDown}{Control>}{Enter}{/Control}');
    const afterToggles = { isOpen: screen.queryByRole('listbox') !== null, text: button.textContent };
    await user.keyboard('{ArrowDown}{Enter}');

    // Assert
    expect(afterToggles).toEqual({ isOpen: true, text: '需求、需求變更單' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(button).toHaveTextContent(/^任務$/);
    expect(button).toHaveFocus();
  });

  it('在「所有類型」上按空白鍵是清空並關上（它不能勾）', async () => {
    // Arrange
    const { user, button } = renderMultiple(['requirement', 'task']);
    button.focus();

    // Act
    await user.keyboard('{Home} ');

    // Assert
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(button).toHaveTextContent('所有類型');
  });

  it('沒給 multiple 時照舊是單選：沒有方框，清單不標多選', async () => {
    // Arrange
    const user = userEvent.setup();
    render(<Select aria-label="類型" value="" options={TYPES} onChange={() => undefined} />);

    // Act
    await user.click(screen.getByRole('combobox', { name: '類型' }));

    // Assert
    const list = screen.getByRole('listbox', { name: '類型' });
    expect(list).not.toHaveAttribute('aria-multiselectable');
    expect(list.querySelector('[data-toggle]')).toBeNull();
  });
});
