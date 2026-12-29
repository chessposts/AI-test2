/*jshint expr:true */

const expect = require('chai').expect;
const Snapshots = require('../src/client/js/snapshots');
const mapUtils = require('../src/server/map/map');

const noFood = { added: [], removed: [] };
const at = (time, x, cells = [{ id: 1, x, y: 0, mass: 10, radius: 20 }]) =>
  ({ time, player: { id: 'a', x, y: 0, cells }, users: [{ id: 'a', x, y: 0, cells }], massFood: [], viruses: [] });

describe('snapshots.js', () => {
  it('should draw steady movement evenly, even when updates arrive unevenly', () => {
    const snapshots = new Snapshots();
    const arrivals = [];
    for (let i = 0; i < 200; i++) arrivals.push({ time: i * 25, now: 1000 + i * 25 + (i * 7 % 10) });
    let previous, smallest = Infinity, largest = -Infinity;
    for (let now = 1000; now < 5900; now += 1000 / 60) {
      while (arrivals.length && arrivals[0].now <= now) {
        const { time, now: arrival } = arrivals.shift();
        snapshots.add(at(time, time), noFood, arrival);
      }
      const view = snapshots.get(now);
      if (view && now > 2000) {
        if (previous !== undefined) {
          smallest = Math.min(smallest, view.player.x - previous);
          largest = Math.max(largest, view.player.x - previous);
        }
        previous = view.player.x;
      }
    }
    // Perfectly even movement is 16.67 per frame
    expect(smallest).to.be.above(15);
    expect(largest).to.be.below(18.5);
  });

  it('should follow cells by id when they are reordered, added or removed', () => {
    const snapshots = new Snapshots();
    const cell = (id, x) => ({ id, x, y: 0, mass: 10, radius: 20 });
    snapshots.add(at(0, 0, [cell(1, 0), cell(2, 100), cell(3, 500)]), noFood, 1000);
    snapshots.add(at(100, 0, [cell(2, 200), cell(1, 10), cell(4, 900)]), noFood, 1100);
    const cells = snapshots.get(1110).users[0].cells; // 60 ms behind: half way
    expect(cells.map(c => [c.id, c.x])).to.deep.equal([[1, 5], [2, 150], [3, 500]]);
  });

  it('should keep eaten food until the drawn time reaches it, and handle food coming back', () => {
    const snapshots = new Snapshots();
    snapshots.add(at(0, 0), { added: [{ id: 1 }, { id: 2 }], removed: [] }, 1000);
    snapshots.add(at(25, 0), { added: [], removed: [1, 2] }, 1025);
    snapshots.add(at(50, 0), { added: [{ id: 2 }], removed: [] }, 1050);
    expect([...snapshots.get(1060).food.keys()]).to.have.members([1, 2]);
    expect([...snapshots.get(1100).food.keys()]).to.deep.equal([2]);
  });
});

describe('getFoodChanges', () => {
  it('should only report food that appears or disappears', () => {
    const food = id => ({ id, x: id, y: id, radius: 10, hue: 1 });
    const known = new Set();
    const ids = changes => [changes.added.map(f => f.id), changes.removed];
    expect(ids(mapUtils.getFoodChanges([food(1), food(2)], known))).to.deep.equal([[1, 2], []]);
    expect(ids(mapUtils.getFoodChanges([food(1), food(2)], known))).to.deep.equal([[], []]);
    expect(ids(mapUtils.getFoodChanges([food(2), food(3)], known))).to.deep.equal([[3], [1]]);
  });
});
