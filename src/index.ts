/**
 * A simple FIFO queue, delivering items in order.
 *
 * Paremeters:
 * `T`: Type that is pushed onto the stack.
 * `R`: Type that the passed `callback` maps to.
 */
// oxlint-disable-next-line id-length -- The names of the public type parameters.
export default class SimpleQueue<T, R = void> {
    private readonly queue: T[] = [];
    /** Stores elements that are finished, by the index they were started at. */
    private readonly stack = new Map<
        number,
        [error: Error | null, result: R, element: T]
    >();
    private readonly worker: (
        element: T,
        callback: (error: Error | null, result: R) => void,
    ) => void;
    private readonly callback: (
        error: Error | null,
        result: R,
        element: T,
    ) => void;
    private readonly done: (() => void) | undefined;
    private readonly concurrent: number;
    private working = 0;
    private lastStarted = 0;
    private finished = 0;
    paused = false;

    /**
     * Creates a new FIFO queue.
     * @param worker - Method to call for each child. Args:
     * @param callback - Method to call when an element was processed.
     * @param done - Method to call once the stack is cleared.
     * @param concurrent - Number of elements to process in parallel. Defaults to 20.
     */
    // oxlint-disable-next-line max-params -- The four parameters are the public API.
    constructor(
        worker: (
            element: T,
            callback: (error: Error | null, result: R) => void,
        ) => void,
        callback: (error: Error | null, result: R, element: T) => void,
        done?: () => void,
        concurrent = 20,
    ) {
        this.worker = worker;
        this.callback = callback;
        this.done = done;
        this.concurrent = concurrent;
    }

    private checkStack(): void {
        let entry = this.stack.get(this.finished);
        while (entry) {
            this.callback(...entry);
            this.stack.delete(this.finished);
            this.finished += 1;
            entry = this.stack.get(this.finished);
        }
        if (this.working === 0 && this.queue.length === 0 && this.done) {
            this.done();
        }
    }

    private scan(): void {
        if (
            this.working === this.concurrent ||
            this.queue.length === 0 ||
            this.paused
        ) {
            return;
        }

        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- The queue is not empty, so `shift` returns an element.
        const element = this.queue.shift() as T;
        const index = this.lastStarted++;

        this.working++;

        this.worker(element, (error, result) => {
            this.working--;
            if (!this.paused && index === this.finished) {
                this.callback(error, result, element);
                this.finished += 1;
                this.checkStack();
            } else {
                this.stack.set(index, [error, result, element]);
            }

            this.scan();
        });
    }

    /**
     * Adds an element to the queue.
     * @param properties - Element to enqueue for processing.
     */
    push(properties: T): void {
        this.queue.push(properties);
        this.scan();
    }
    /**
     * Clears the queue (can't stop running processes).
     */
    abort(): void {
        this.queue.length = 0;
        // `cb` won't be called any more
        this.paused = true;
    }

    /**
     * Pause the queue execution.
     * Will not stop already in-flight items.
     */
    pause(): void {
        this.paused = true;
    }
    /**
     * Resume the queue execution,
     * and catch up with remaining items.
     */
    resume(): void {
        this.paused = false;
        this.scan();
        this.checkStack();
    }
}
