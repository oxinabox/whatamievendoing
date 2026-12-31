// The Age Lightning switch: ticked, the cards draw their age bolts. One choice for Me and Team, saved in the browser.
export const LIGHTNING_KEY = 'whatamievendoing.ageLightning';

// Anything but a saved '1' is off, and a storage that cannot be read is off too.
const savedOn = (storage) => {
  try {
    return storage.getItem(LIGHTNING_KEY) === '1';
  } catch {
    return false;
  }
};

export function createLightning({ doc = document, storage, onChange }) {
  let on = savedOn(storage);
  const label = doc.createElement('label');
  label.className = 'age-switch';
  const box = doc.createElement('input');
  box.type = 'checkbox';
  box.checked = on;
  const text = doc.createElement('span');
  text.textContent = 'Age Lightning';
  label.append(box, text);
  box.addEventListener('change', () => {
    on = box.checked;
    // A save that fails is not an error: the choice holds until the page reloads.
    try {
      storage.setItem(LIGHTNING_KEY, on ? '1' : '0');
    } catch {
      // storage is full or blocked
    }
    onChange(on);
  });
  return { label, on: () => on };
}
