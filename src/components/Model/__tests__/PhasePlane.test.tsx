import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import PhasePlane from '../PhasePlane';

describe('PhasePlane', () => {
  test('reports the APD and applies the Cell tab rule to an S2', () => {
    render(<PhasePlane />);
    expect(screen.getByText(/APD 165 ms/)).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox'));
    // S2 at 200 ms is too early for the Normal Cell (it captures from 205 ms)
    expect(screen.getByText(/stimulus response only/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('S2 start time'), { target: { value: '250' } });
    expect(screen.getByText(/→ captured/)).toBeTruthy();
  });

  test('Play moves the state along the trajectory', () => {
    let now = 0;
    const queue: FrameRequestCallback[] = [];
    const raf = jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      queue.push(cb);
      return queue.length;
    });
    const caf = jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
    jest.spyOn(performance, 'now').mockImplementation(() => now);
    render(<PhasePlane />);
    const time = screen.getByLabelText('Time') as HTMLInputElement;
    expect(time.value).toBe('0');
    fireEvent.click(screen.getByText('▶ Play'));
    act(() => {
      for (let i = 0; i < 30; i++) {
        now += 100;
        const cb = queue.shift();
        if (cb) cb(now);
      }
    });
    expect(Number(time.value)).toBeGreaterThan(20);
    raf.mockRestore();
    caf.mockRestore();
  });
});
