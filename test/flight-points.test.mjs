import assert from 'node:assert/strict';
import test from 'node:test';
import { correctionError } from '../data-card/performance-phases.js';
import { createUnitControls } from '../data-card/units.js';

const samplePoints={
  "off": {
    "utc": "23:30",
    "fuel": 4500,
    "event": false
  },
  "toc": {
    "utc": "00:00",
    "fuel": 4000,
    "event": true
  },
  "tod": {
    "utc": "01:00",
    "fuel": 3300,
    "event": false
  },
  "on": {
    "utc": "01:20",
    "fuel": 3100,
    "event": true
  }
};
const cases=[
  [
    "OFF kg entry corrected in lb",
    "full",
    "off",
    {
      "utc": "23:30",
      "fuel": 4600
    },
    null
  ],
  [
    "OFF correction during flight",
    {
      "off": {
        "utc": "23:30",
        "fuel": 4500,
        "event": false
      }
    },
    "off",
    {
      "utc": "23:25",
      "fuel": 4300
    },
    null
  ],
  [
    "TOC after midnight",
    "full",
    "toc",
    {
      "utc": "00:05",
      "fuel": 3900
    },
    null
  ],
  [
    "TOD after flight closed",
    "full",
    "tod",
    {
      "utc": "00:55",
      "fuel": 3200
    },
    null
  ],
  [
    "ON after flight closed",
    "full",
    "on",
    {
      "utc": "01:25",
      "fuel": 3000
    },
    null
  ],
  [
    "previous FOB conflict",
    "full",
    "toc",
    {
      "utc": "00:00",
      "fuel": 4501
    },
    "CHECK FOB POINT ORDER"
  ],
  [
    "next FOB conflict",
    "full",
    "toc",
    {
      "utc": "00:00",
      "fuel": 3200
    },
    "CHECK FOB POINT ORDER"
  ],
  [
    "next UTC conflict",
    "full",
    "toc",
    {
      "utc": "01:01",
      "fuel": 4000
    },
    "CHECK UTC POINT ORDER"
  ],
  [
    "OFF correction invalidates later time",
    "full",
    "off",
    {
      "utc": "00:01",
      "fuel": 4500
    },
    "CHECK UTC POINT ORDER"
  ],
  [
    "12-hour limit",
    "full",
    "on",
    {
      "utc": "12:00",
      "fuel": 3100
    },
    "CHECK UTC POINT ORDER"
  ],
  [
    "invalid UTC",
    "full",
    "off",
    {
      "utc": "24:00",
      "fuel": 4500
    },
    "INVALID UTC OR FUEL"
  ],
  [
    "negative FOB",
    "full",
    "on",
    {
      "utc": "01:20",
      "fuel": -1
    },
    "INVALID UTC OR FUEL"
  ],
  [
    "unconfirmed point",
    {
      "off": {
        "utc": "23:30",
        "fuel": 4500,
        "event": false
      }
    },
    "toc",
    {
      "utc": "00:00",
      "fuel": 4000
    },
    "POINT NOT CONFIRMED"
  ]
];
for(const [name,points,stage,point,expected] of cases){
  test(name,()=>{
    const source=points==='full'?samplePoints:points;
    const before=JSON.stringify(source);
    assert.equal(correctionError(source,stage,point),expected);
    assert.equal(JSON.stringify(source),before);
  });
}
test('KG mistaken entry can be corrected in LB without double conversion',()=>{
  const field={value:'',dataset:{inputUnit:'weight',roundInput:'round'}};
  const form={querySelectorAll:selector=>selector==='[data-input-unit="weight"]'?[field]:[]};
  const units=createUnitControls(form);
  units.select('weight','kg');
  field.value='3200';
  const mistaken=Math.round(units.read(field));
  assert.equal(mistaken,7055);
  units.write(field,mistaken);
  units.select('weight','lb');
  assert.equal(units.read(field),mistaken);
  field.value='3200';
  units.forget(field);
  assert.equal(units.read(field),3200);
  units.write(field,3200);
  units.select('weight','kg');
  assert.equal(units.read(field),3200);
  units.select('weight','lb');
  assert.equal(units.read(field),3200);
});
