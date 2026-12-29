/*jshint expr:true */

const expect = require('chai').expect;
const config = require('../config');
const mapUtils = require('../src/server/map/map');
const Score = require('../src/client/js/score');

const { Bot, pickName } = mapUtils.botUtils;
const { Player } = mapUtils.playerUtils;

const setup = (mass, x = 2500, y = 2500) => {
  const map = new mapUtils.Map(config);
  const bot = new Bot('Bot_Test', 400);
  bot.init({ x, y }, mass);
  map.players.pushNew(bot);
  const addPlayer = (px, py, playerMass) => {
    const player = new Player('p' + px);
    player.init({ x: px, y: py }, playerMass);
    map.players.pushNew(player);
  };
  const think = () => {
    bot.think(map, config.gameWidth, config.gameHeight, Infinity);
    return bot.target;
  };
  return { map, bot, addPlayer, think };
};

describe('bots', () => {
  it('should go to the nearest food', () => {
    const { map, think } = setup(20);
    map.food.data = [{ x: 2600, y: 2500, radius: 10 }, { x: 2500, y: 1000, radius: 10 }];
    expect(think()).to.deep.equal({ x: 500, y: 0 });
  });

  it('should run from bigger players, even with food nearby', () => {
    const { map, addPlayer, think } = setup(20);
    map.food.data = [{ x: 2520, y: 2500, radius: 10 }];
    addPlayer(2700, 2500, 200);
    expect(think().x).to.be.below(0);
  });

  it('should chase smaller players', () => {
    const { addPlayer, think } = setup(200);
    addPlayer(2500, 2800, 20);
    expect(think().y).to.be.above(0);
  });

  it('should turn along the wall instead of being trapped against it', () => {
    const { addPlayer, think } = setup(20, 50, 2500);
    addPlayer(250, 2520, 200);
    const target = think();
    expect(target.x).to.equal(0);
    expect(Math.abs(target.y)).to.equal(500);
  });

  it('should avoid viruses only when big enough to be split by them', () => {
    for (const [mass, avoids] of [[20, false], [300, true]]) {
      const { map, bot, think } = setup(mass);
      map.food.data = [{ x: 3500, y: 2500, radius: 10 }];
      map.viruses.data = [{ x: 2500 + bot.cells[0].radius + 90, y: 2500, radius: 70, mass: 120 }];
      expect(think().x < 0).to.equal(avoids);
    }
  });

  it('should shrink back to its own size limit', () => {
    const { bot } = setup(1000);
    expect(bot.sizeLimit).to.be.within(25, 400);
    for (let i = 0; i < 120; i++) bot.shrinkToLimit(10);
    expect(bot.massTotal).to.be.at.most(bot.sizeLimit).and.above(bot.sizeLimit * 0.8);
  });

  it('should have unique names and never receive updates', () => {
    const { map, bot } = setup(20);
    expect(pickName([bot])).to.match(/^Bot_\w+$/).and.not.equal(bot.name);
    let updates = 0;
    map.enumerateWhatPlayersSee(() => updates++);
    expect(updates).to.equal(0);
  });
});

describe('zoom', () => {
  const player = (mass) => {
    const result = new Player('a');
    result.init({ x: 2500, y: 2500 }, mass);
    return result;
  };

  it('should zoom out with size, within limits', () => {
    expect(player(10).zoom).to.equal(1);
    expect(player(200).zoom).to.be.below(player(100).zoom);
    expect(player(1000000).zoom).to.equal(0.45);
  });

  it('should change gradually', () => {
    const p = player(10);
    p.changeCellMass(0, 1000);
    p.updateZoom();
    expect(p.zoom).to.be.within(0.95, 0.999);
    for (let i = 0; i < 600; i++) p.updateZoom();
    expect(p.zoom).to.be.closeTo(p.getZoomGoal(), 0.001);
  });

  it('should show more of the map when zoomed out', () => {
    const seen = (mass) => {
      const map = new mapUtils.Map(config);
      const p = player(mass);
      p.screenWidth = p.screenHeight = 1000;
      map.players.pushNew(p);
      map.food.data = [{ id: 1, x: 2500 + 700, y: 2500, radius: 10 }];
      let count;
      map.enumerateWhatPlayersSee((data, players, food) => count = food.added.length);
      return count;
    };
    expect(seen(10)).to.equal(0);
    expect(seen(1000)).to.equal(1);
  });
});

describe('score', () => {
  const element = () => {
    const parts = { '.current': {}, '.best': {} };
    return { parts, querySelector: name => parts[name] };
  };

  it('should track the current, highest and best score', () => {
    const stored = { bestScore: '50' };
    const storage = { getItem: key => stored[key], setItem: (key, value) => stored[key] = value };
    const box = element();
    const score = new Score(box, storage);
    score.update(40);
    expect(box.parts['.best'].textContent).to.equal(50);
    score.update(70);
    score.update(60);
    expect([score.current, score.highest, score.best, stored.bestScore]).to.deep.equal([60, 70, 70, '70']);
    score.start();
    expect([score.current, score.highest, score.best]).to.deep.equal([0, 0, 70]);
  });

  it('should work when storage is blocked', () => {
    const blocked = () => { throw new Error('blocked'); };
    const score = new Score(element(), { getItem: blocked, setItem: blocked });
    score.update(5);
    expect(score.best).to.equal(5);
  });
});
