import { HttpException } from '@nestjs/common';
import { DbErrorFilter } from './db-error.filter';

describe('DbErrorFilter', () => {
  const makeHost = () => {
    const json = jest.fn();
    const status = jest.fn(() => ({ json }));
    return {
      status,
      json,
      host: {
        switchToHttp: () => ({ getResponse: () => ({ status }) }),
      } as any,
    };
  };

  it('maps a Postgres 22P02 (wrapped by drizzle) to 400', () => {
    const { host, status, json } = makeHost();
    const filter = new DbErrorFilter({} as any);
    filter.catch({ cause: { code: '22P02' } }, host);
    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 400 }),
    );
  });

  it('leaves other errors to the default handler', () => {
    const { host, status } = makeHost();
    const filter = new DbErrorFilter({ reply: jest.fn() } as any);
    const spy = jest
      .spyOn(Object.getPrototypeOf(DbErrorFilter.prototype), 'catch')
      .mockImplementation(() => undefined);
    filter.catch(new HttpException('x', 404), host);
    filter.catch({ code: '23505' }, host);
    expect(status).not.toHaveBeenCalled();
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
