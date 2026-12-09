import { registerDecorator, ValidationOptions } from 'class-validator';

/** [[x, y, t], ...] 형태이고 길이가 1~max 인지 */
export function IsPoints(max: number, options?: ValidationOptions): PropertyDecorator {
  return (target: object, propertyName: string | symbol) => {
    registerDecorator({
      name: 'isPoints',
      target: target.constructor,
      propertyName: propertyName.toString(),
      constraints: [max],
      options: {
        message: `$property must be 1~${max} [x, y, t] number tuples`,
        ...options,
      },
      validator: {
        validate(value: unknown): boolean {
          return (
            Array.isArray(value) &&
            value.length >= 1 &&
            value.length <= max &&
            value.every(
              (p) =>
                Array.isArray(p) &&
                p.length === 3 &&
                p.every((n) => typeof n === 'number' && Number.isFinite(n)),
            )
          );
        },
      },
    });
  };
}
