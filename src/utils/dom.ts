/** Close the sheet a button sits in. */
export const closeSheet = (button: Element) => (button.closest('dialog') as HTMLDialogElement | null)?.close();
