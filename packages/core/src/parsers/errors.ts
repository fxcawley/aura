export class ShapeChangedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ShapeChangedError";
  }
}
