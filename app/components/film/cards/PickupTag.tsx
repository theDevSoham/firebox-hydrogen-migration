import {dayNames, type DishRules, type nextPickup} from '~/lib/pickup';

/**
 * The pickup tag on a dish card (PORTING-DECISIONS.md · D.9): a kraft ticket with the first day
 * the dish can be collected if it's ordered now, and the weekdays it's made on when it isn't
 * made every day. A special follows the calendar: before its orders open, the ticket says when.
 */
export function PickupTag({
  dish,
  next,
}: {
  dish: DishRules;
  next: ReturnType<typeof nextPickup>;
}) {
  // Sun 20 Dec, 10 am: the day is set big, the time under it.
  const [opensDay, opensTime] = next.opens?.split(', ') ?? [];
  const weekdays = next.day !== null && !next.special && dish.days.length > 0;
  return (
    <p className="fb-tag">
      <span className="fb-yanone fb-tag__label">
        {next.day ? 'Pick up from' : next.opens ? 'Orders open' : 'Pick up'}
      </span>{' '}
      <span className="fb-anton fb-tag__day">
        {next.day ?? opensDay ?? 'Dates soon'}
      </span>
      {opensTime && (
        <>
          {' '}
          <span className="fb-yanone fb-tag__only">at {opensTime}</span>
        </>
      )}
      {weekdays && (
        <>
          {' '}
          <span className="fb-yanone fb-tag__only">
            {dayNames(dish.days)} only
          </span>
        </>
      )}
      {next.special && next.day && (
        <>
          {' '}
          <span className="fb-yanone fb-tag__only">
            Order by {next.orderBy}
          </span>
        </>
      )}
    </p>
  );
}
