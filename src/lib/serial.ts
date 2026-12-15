// AI-generated (Claude)
// Keep multi-step keychain changes ordered, including after a rejected operation.
export function serialQueue() {
  let tail = Promise.resolve();
  return <T>(work: () => Promise<T>): Promise<T> => {
    const result = tail.then(work);
    tail = result.then(() => undefined, () => undefined);
    return result;
  };
}
