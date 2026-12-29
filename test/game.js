/*jshint expr:true */

const expect = require('chai').expect;
const config = require('../config');
const util = require('../src/server/lib/util');
const validate = require('../src/server/lib/validate');
const LoginLimiter = require('../src/server/lib/loginLimiter');
const mapUtils = require('../src/server/map/map');

describe('validate.js', () => {
  const junk = [undefined, null, 1, 'text', [], {}, { name: null }, { x: null, y: 1 }, { message: {} }];

  it('should never throw on malformed messages', () => {
    for (const data of junk) {
      expect(validate.playerName(data)).to.equal(null);
      expect(validate.target(data)).to.equal(null);
      expect(validate.chatMessage(data)).to.equal(null);
      expect(validate.commandArgs(data)).to.deep.equal([]);
      expect(validate.screenSize(data, 100, 50)).to.deep.equal({ screenWidth: 100, screenHeight: 50 });
    }
  });

  it('should accept normal names and reject long or invalid ones', () => {
    expect(validate.playerName({ name: 'bob_1' })).to.equal('bob_1');
    expect(validate.playerName({ name: '' })).to.equal('');
    expect(validate.playerName({ name: 'x'.repeat(26) })).to.equal(null);
    expect(validate.playerName({ name: '<b>' })).to.equal(null);
  });

  it('should cap the screen size', () => {
    expect(validate.screenSize({ screenWidth: 99999, screenHeight: 800 }, 3440, 1440))
      .to.deep.equal({ screenWidth: 3440, screenHeight: 800 });
  });

  it('should keep the direction of keyboard targets', () => {
    const target = validate.target({ x: Number.MAX_VALUE, y: 0 });
    expect(target.x).to.be.above(0);
    expect(Math.hypot(target.x, target.y)).to.be.below(Infinity);
  });
});

describe('loginLimiter.js', () => {
  it('should block after too many failures, then let the address try again', () => {
    const limiter = new LoginLimiter(3, 1000);
    for (let i = 0; i < 3; i++) {
      expect(limiter.isBlocked('a', 0)).to.equal(false);
      limiter.addFailure('a', 0);
    }
    expect(limiter.isBlocked('a', 999)).to.equal(true);
    expect(limiter.isBlocked('b', 999)).to.equal(false);
    expect(limiter.isBlocked('a', 1000)).to.equal(false);
  });
});

describe('map', () => {
  it('should delete exactly the viruses that were hit', () => {
    const map = new mapUtils.Map(config);
    map.viruses.data = [0, 1, 2, 3, 4, 5].map(id => ({ id }));
    map.viruses.delete([3, 5]);
    expect(map.viruses.data.map(virus => virus.id)).to.deep.equal([0, 1, 2, 4]);
    map.viruses.delete([]);
    expect(map.viruses.data.length).to.equal(4);
  });

  it('should ignore splitting before the player has joined', () => {
    const player = new mapUtils.playerUtils.Player('id');
    expect(() => player.userSplit(16, 10)).not.to.throw();
    expect(player.cells.length).to.equal(0);
  });

  it('should place new players away from existing cells', () => {
    const map = new mapUtils.Map(config);
    const player = new mapUtils.playerUtils.Player('id');
    player.init({ x: 2500, y: 2500 }, 1000);
    map.players.pushNew(player);
    const cells = map.players.getAllCells();
    const average = (place) => {
      let total = 0;
      for (let i = 0; i < 2000; i++) {
        total += util.getDistance({ radius: 23, ...place() }, cells[0]);
      }
      return total / 2000;
    };
    const random = average(() => util.randomPosition(23));
    const farthest = average(() => util.uniformPosition(cells, 23));
    expect(farthest).to.be.above(random * 1.3);
  });
});
