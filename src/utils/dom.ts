import { leave } from './motion';

/** Close the sheet a button sits in. */
export const closeSheet = (button: Element) => leave(button.closest('dialog') as HTMLDialogElement | null);
