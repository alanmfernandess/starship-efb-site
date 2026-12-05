// FAA DRS BE-2000 MMEL, Revision 0b, 2 April 1998.
export const entries = [
  {
    "ata": "21-01",
    "title": "Cabin Altitude High Annunciator",
    "system": "AIR CONDITIONING",
    "page": "21-1",
    "pdfPage": 18,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "(O)",
        "remarks": [
          "May be inoperative for unpressurized flight."
        ]
      },
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": true,
        "procedures": "",
        "remarks": [
          "May be inoperative for pressurized flight at or below 10,000 ft. msl."
        ]
      }
    ],
    "key": "21-01"
  },
  {
    "ata": "21-02",
    "title": "Cabin Differential High Annunciator",
    "system": "AIR CONDITIONING",
    "page": "21-1",
    "pdfPage": 18,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "(O)",
        "remarks": [
          "May be inoperative for unpressurized flight."
        ]
      }
    ],
    "key": "21-02"
  },
  {
    "ata": "21-03",
    "title": "Cabin Altitude/ Pressure Differential Indicator",
    "system": "AIR CONDITIONING",
    "page": "21-1",
    "pdfPage": 18,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "(O)",
        "remarks": [
          "May be inoperative for unpressurized flight."
        ]
      }
    ],
    "key": "21-03"
  },
  {
    "ata": "21-04",
    "title": "Cabin Rate-of-Climb Indicator",
    "system": "AIR CONDITIONING",
    "page": "21-1",
    "pdfPage": 18,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "May be inoperative for pressurized flight provided Cabin Altitude/ Pressure Differential Indicator is operative."
        ]
      },
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": true,
        "procedures": "(O)",
        "remarks": [
          "May be inoperative for unpressurized flight."
        ]
      }
    ],
    "key": "21-04"
  },
  {
    "ata": "21-05",
    "title": "Automatic Pressure Controller",
    "system": "AIR CONDITIONING",
    "page": "21-1",
    "pdfPage": 18,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "(O)",
        "remarks": [
          "May be inoperative for unpressurized flight."
        ]
      }
    ],
    "key": "21-05"
  },
  {
    "ata": "21-06",
    "title": "Bleed Air Fail Annunciators",
    "system": "AIR CONDITIONING",
    "page": "21-1",
    "pdfPage": 18,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "2",
        "required": "1",
        "explicitOr": false,
        "procedures": "(O)",
        "remarks": [
          "One may be inoperative provided:",
          "a) Bleed Air Valve is closed on inoperative side.",
          "b) Aircraft is not operated above FL 250 and",
          "c) Aircraft is not operated in known or forecast icing conditions."
        ]
      }
    ],
    "key": "21-06"
  },
  {
    "ata": "21-07",
    "title": "Air Conditioner",
    "system": "AIR CONDITIONING",
    "page": "21-2",
    "pdfPage": 19,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "(M)",
        "remarks": [
          "May be inoperative provided:",
          "a) Cabin temperature remains within limits as stated in AFM and",
          "b) High windshield heat is available for defogging."
        ]
      }
    ],
    "key": "21-07"
  },
  {
    "ata": "22-01",
    "title": "Autopilot System",
    "system": "AUTO FLIGHT",
    "page": "22-1",
    "pdfPage": 20,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "(M)",
        "remarks": [
          "May be inoperative for two pilot operations. Must be operative for single pilot operations."
        ]
      }
    ],
    "key": "22-01"
  },
  {
    "ata": "22-02",
    "title": "Yaw Damper",
    "system": "AUTO FLIGHT",
    "page": "22-1",
    "pdfPage": 20,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "(M)",
        "remarks": [
          "May be inoperative for flights not requiring an autopilot."
        ]
      }
    ],
    "key": "22-02"
  },
  {
    "ata": "23-01",
    "title": "Communications Systems (VHF, HF, UHF)",
    "system": "COMMUNICATIONS",
    "page": "23-1",
    "pdfPage": 21,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "-",
        "required": "-",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "As required by FAR"
        ]
      }
    ],
    "key": "23-01"
  },
  {
    "ata": "23-02",
    "title": "Passenger Address System",
    "system": "COMMUNICATIONS",
    "page": "23-1",
    "pdfPage": 21,
    "optional": false,
    "scope": "",
    "options": [],
    "key": "23-02"
  },
  {
    "ata": "23-02(1)",
    "title": "Passenger Address System · Passenger",
    "system": "COMMUNICATIONS",
    "page": "23-1",
    "pdfPage": 21,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "B",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "(O)",
        "remarks": [
          "May be inoperative provided alternate normal and emergency procedures and/or operating restrictions are established and used."
        ]
      }
    ],
    "key": "23-02(1)"
  },
  {
    "ata": "23-02(2)",
    "title": "Passenger Address System · Cargo Configuration",
    "system": "COMMUNICATIONS",
    "page": "23-1",
    "pdfPage": 21,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "D",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": []
      }
    ],
    "key": "23-02(2)"
  },
  {
    "ata": "23-03",
    "title": "Static Discharge Wicks",
    "system": "COMMUNICATIONS",
    "page": "23-1",
    "pdfPage": 21,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "18",
        "required": "-",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "One wick may be missing or damaged on each control surface."
        ]
      }
    ],
    "key": "23-03"
  },
  {
    "ata": "23-04",
    "title": "Cockpit Voice Recorder (CVR) System",
    "system": "COMMUNICATIONS",
    "page": "23-1",
    "pdfPage": 21,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "A",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "May be inoperative provided repairs are made within three flight days."
        ]
      }
    ],
    "key": "23-04"
  },
  {
    "ata": "23-05",
    "title": "Boom Microphones",
    "system": "COMMUNICATIONS",
    "page": "23-2",
    "pdfPage": 22,
    "optional": true,
    "scope": "",
    "options": [],
    "key": "23-05"
  },
  {
    "ata": "23-05(1)",
    "title": "Boom Microphones · Cockpit Voice Recorder Equipped to Record Boom Microphone per FAR 135.151(d)",
    "system": "COMMUNICATIONS",
    "page": "23-2",
    "pdfPage": 22,
    "optional": true,
    "scope": "CVR and FDR installations",
    "options": [
      {
        "category": "A",
        "installed": "-",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "May be inoperative provided:",
          "a) Flight Data Recorder (FDR) operates normally and",
          "b) Repairs are made within three flight days."
        ]
      }
    ],
    "key": "23-05(1)"
  },
  {
    "ata": "23-05(2)",
    "title": "Boom Microphones · Cockpit Voice Recorder Not Equipped to Record Boom Microphone",
    "system": "COMMUNICATIONS",
    "page": "23-2",
    "pdfPage": 22,
    "optional": true,
    "scope": "CVR and FDR installations",
    "options": [
      {
        "category": "D",
        "installed": "-",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": []
      }
    ],
    "key": "23-05(2)"
  },
  {
    "ata": "23-05(1)",
    "title": "Boom Microphones · Cockpit Voice Recorder Equipped to Record Boom Microphone per FAR 135.151(d)",
    "system": "COMMUNICATIONS",
    "page": "23-2",
    "pdfPage": 22,
    "optional": true,
    "scope": "CVR installation only",
    "options": [
      {
        "category": "A",
        "installed": "-",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "May be inoperative provided repairs are made within three flight days."
        ]
      }
    ],
    "key": "23-05(1):2"
  },
  {
    "ata": "23-05(2)",
    "title": "Boom Microphones · Cockpit Voice Recorder Not Equipped to Record Boom Microphone",
    "system": "COMMUNICATIONS",
    "page": "23-2",
    "pdfPage": 22,
    "optional": true,
    "scope": "CVR installation only",
    "options": [
      {
        "category": "D",
        "installed": "-",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": []
      }
    ],
    "key": "23-05(2):2"
  },
  {
    "ata": "25-01",
    "title": "Passenger Seat",
    "system": "EQUIPMENT/FURNISHINGS",
    "page": "25-1",
    "pdfPage": 23,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "-",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "All may be inoperative provided:",
          "a) Affected seat does not block emergency egress to an aisle or exit and",
          "b) Affected seat is blocked and placarded \"DO NOT OCCUPY\".",
          "NOTE:",
          "1. A seat with an inoperative seatbelt or shoulder harness is considered to be inoperative.",
          "2. A seat with an inoperative recline mechanism is considered to be inoperative if the seat back cannot be secured in the upright position."
        ]
      }
    ],
    "key": "25-01"
  },
  {
    "ata": "25-02",
    "title": "Emergency Locator Transmitter (ELT)",
    "system": "EQUIPMENT/FURNISHINGS",
    "page": "25-1",
    "pdfPage": 23,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "As required by FAR"
        ]
      },
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": true,
        "procedures": "",
        "remarks": [
          "May be inoperative for published scheduled flights in scheduled air carrier service."
        ]
      }
    ],
    "key": "25-02"
  },
  {
    "ata": "25-03",
    "title": "Flotation Devices",
    "system": "EQUIPMENT/FURNISHINGS",
    "page": "25-1",
    "pdfPage": 23,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "D",
        "installed": "-",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "Any in excess of those required by FAR may be missing or inoperative."
        ]
      }
    ],
    "key": "25-03"
  },
  {
    "ata": "25-04",
    "title": "First Aid Kits",
    "system": "EQUIPMENT/FURNISHINGS",
    "page": "25-1",
    "pdfPage": 23,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "D",
        "installed": "-",
        "required": "-",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "Any in excess of those required by FAR may be incomplete or missing provided required distribution is maintained."
        ]
      }
    ],
    "key": "25-04"
  },
  {
    "ata": "25-05",
    "title": "Passenger Convenience Item(s)",
    "system": "EQUIPMENT/FURNISHINGS",
    "page": "25-2",
    "pdfPage": 24,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": null,
        "installed": "-",
        "required": "-",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "Passenger convenience items, as expressed in this MMEL are those related to passenger convenience, comfort, or entertainment such as, but not limited to, galley equipment, movie equipment, ash trays, stereo equipment, overhead reading lamps, etc. Items addressed elsewhere in this document shall not be included. (M) and (O) procedures may be required and included in the air carrier's appropriate document."
        ]
      }
    ],
    "key": "25-05"
  },
  {
    "ata": "26-01",
    "title": "Portable Fire Extinguishers",
    "system": "FIRE PROTECTION",
    "page": "26-1",
    "pdfPage": 25,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "D",
        "installed": "-",
        "required": "-",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "Any in excess of those required by FAR may be inoperative or missing provided:",
          "a) The inoperative fire extinguisher is tagged inoperative, removed from the installed location, and placed out of sight so it can not be mistaken for a functional unit and",
          "b) Required distribution is maintained."
        ]
      }
    ],
    "key": "26-01"
  },
  {
    "ata": "27-01",
    "title": "Flap/Forward Wing Extend/Transit Annunciator",
    "system": "FLIGHT CONTROLS",
    "page": "27-1",
    "pdfPage": 26,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "May be inoperative provided:",
          "a) Flaps and Forward Wing are checked for full range of operation and",
          "b) EICAS Flap Monitor Fail message is not illuminated."
        ]
      }
    ],
    "key": "27-01"
  },
  {
    "ata": "28-01",
    "title": "Fuel Low Level Annunciator",
    "system": "FUEL",
    "page": "28-1",
    "pdfPage": 27,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "2",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "May be inoperative provided:",
          "a) Associated Stand-by Fuel Pump is in the ON position and",
          "b) During two-engine operations fuel cross-transfer in flight is prohibited."
        ]
      }
    ],
    "key": "28-01"
  },
  {
    "ata": "28-02",
    "title": "Fuel Temperature Indicator",
    "system": "FUEL",
    "page": "28-1",
    "pdfPage": 27,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "May be inoperative provided:",
          "a) Fuel has not been exposed to temperatures below limits specified in AFM within the past 12 hours and",
          "b) Aircraft is operated in OAT higher than fuel temperature limit as specified in AFM."
        ]
      }
    ],
    "key": "28-02"
  },
  {
    "ata": "30-01",
    "title": "Engine Anti-Ice Actuator Motors",
    "system": "ICE AND RAIN PROTECTION",
    "page": "30-1",
    "pdfPage": 28,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "4",
        "required": "2",
        "explicitOr": false,
        "procedures": "(M)",
        "remarks": [
          "Either main or standby motor on each side may be inoperative."
        ]
      }
    ],
    "key": "30-01"
  },
  {
    "ata": "30-02",
    "title": "Fuel Vent Heaters",
    "system": "ICE AND RAIN PROTECTION",
    "page": "30-1",
    "pdfPage": 28,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "2",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "May be inoperative provided aircraft is not operated in known or forecast icing conditions."
        ]
      }
    ],
    "key": "30-02"
  },
  {
    "ata": "30-03",
    "title": "Pitot/Static Heaters",
    "system": "ICE AND RAIN PROTECTION",
    "page": "30-1",
    "pdfPage": 28,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "B",
        "installed": "2",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "Left Pitot tube must be operative for IFR passenger carrying and for flights into known or forecast icing conditions.",
          "NOTE: Two heated pitot tubes are required for these conditions if a second airspeed indicator is installed and operative."
        ]
      }
    ],
    "key": "30-03"
  },
  {
    "ata": "30-04",
    "title": "Stall Warning Heat",
    "system": "ICE AND RAIN PROTECTION",
    "page": "30-1",
    "pdfPage": 28,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "2",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "May be inoperative provided aircraft is not operated in known or forecast icing conditions."
        ]
      }
    ],
    "key": "30-04"
  },
  {
    "ata": "30-05",
    "title": "Windshield Wipers",
    "system": "ICE AND RAIN PROTECTION",
    "page": "30-1",
    "pdfPage": 28,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "2",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "May be inoperative provided aircraft is not operated in precipitation within 5 nautical miles of the airport of takeoff or intended landing."
        ]
      }
    ],
    "key": "30-05"
  },
  {
    "ata": "30-06",
    "title": "Windshield Heaters",
    "system": "ICE AND RAIN PROTECTION",
    "page": "30-1",
    "pdfPage": 28,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "2",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "High heat may be inoperative provided:",
          "a) Aircraft is not operated in known or forecast icing conditions and",
          "b) Air Conditioning is operative."
        ]
      }
    ],
    "key": "30-06"
  },
  {
    "ata": "30-07",
    "title": "Pilot's Windshield Control",
    "system": "ICE AND RAIN PROTECTION",
    "page": "30-2",
    "pdfPage": 29,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "2",
        "required": "1",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "Standby position may be inoperative provided flight is not conducted in known or forecast icing conditions.",
          "NOTE: Normal position must be operative."
        ]
      }
    ],
    "key": "30-07"
  },
  {
    "ata": "30-08",
    "title": "Airfoil Deice System",
    "system": "ICE AND RAIN PROTECTION",
    "page": "30-2",
    "pdfPage": 29,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "May be inoperative provided aircraft is not operated in known or forecast icing conditions."
        ]
      }
    ],
    "key": "30-08"
  },
  {
    "ata": "31-01",
    "title": "Flight Hour Recorder",
    "system": "INDICATING/RECORDING SYSTEMS",
    "page": "31-1",
    "pdfPage": 30,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "(O)",
        "remarks": []
      }
    ],
    "key": "31-01"
  },
  {
    "ata": "31-02",
    "title": "Flight Data Recorder (FDR)",
    "system": "INDICATING/RECORDING SYSTEMS",
    "page": "31-1",
    "pdfPage": 30,
    "optional": true,
    "scope": "",
    "options": [
      {
        "category": "B",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "May be inoperative provided Cockpit Voice Recorder is operative."
        ]
      }
    ],
    "key": "31-02"
  },
  {
    "ata": "31-03",
    "title": "Electric Digital Clocks",
    "system": "INDICATING/RECORDING SYSTEMS",
    "page": "31-1",
    "pdfPage": 30,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "2",
        "required": "1",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "Co-pilot's clock may be inoperative for IFR operations."
        ]
      },
      {
        "category": "C",
        "installed": "2",
        "required": "0",
        "explicitOr": true,
        "procedures": "",
        "remarks": [
          "May be inoperative for VFR operations."
        ]
      }
    ],
    "key": "31-03"
  },
  {
    "ata": "32-01",
    "title": "Landing Gear Handle Lights",
    "system": "LANDING GEAR",
    "page": "32-1",
    "pdfPage": 31,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "2",
        "required": "1",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "One bulb may be inoperative."
        ]
      }
    ],
    "key": "32-01"
  },
  {
    "ata": "32-02",
    "title": "Anti-Skid System",
    "system": "LANDING GEAR",
    "page": "32-1",
    "pdfPage": 31,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "May be inoperative provided:",
          "a) Anti-Skid is turned OFF and",
          "b) Anti-Skid OFF performance data is observed."
        ]
      }
    ],
    "key": "32-02"
  },
  {
    "ata": "33-01",
    "title": "Cabin Light System",
    "system": "LIGHTS",
    "page": "33-1",
    "pdfPage": 32,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "May be inoperative provided lighting configuration is acceptable to the flight crew."
        ]
      }
    ],
    "key": "33-01"
  },
  {
    "ata": "33-02",
    "title": "Cockpit/ Flight Deck/ Flight Compartment and Instrument Lighting System",
    "system": "LIGHTS",
    "page": "33-1",
    "pdfPage": 32,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "-",
        "required": "-",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "Individual lights may be inoperative provided remaining lights are:",
          "a) Sufficient to clearly illuminate all required instruments, controls and other devices for which it is provided,",
          "b) Positioned so that direct rays are shielded from flight crewmembers eyes and",
          "c) Lighting configuration and intensity is acceptable to the flight crew."
        ]
      }
    ],
    "key": "33-02"
  },
  {
    "ata": "33-03",
    "title": "Passenger Notice (Fasten Seat Belt - No Smoking Signs)",
    "system": "LIGHTS",
    "page": "33-1",
    "pdfPage": 32,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "-",
        "required": "0",
        "explicitOr": false,
        "procedures": "(O)",
        "remarks": [
          "May be inoperative provided appropriate verbal briefings are given to passengers."
        ]
      }
    ],
    "key": "33-03"
  },
  {
    "ata": "33-04",
    "title": "Position Light System",
    "system": "LIGHTS",
    "page": "33-1",
    "pdfPage": 32,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "May be inoperative for day operations."
        ]
      }
    ],
    "key": "33-04"
  },
  {
    "ata": "33-05",
    "title": "Anti-collision Light System",
    "system": "LIGHTS",
    "page": "33-1",
    "pdfPage": 32,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "B",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "May be inoperative for day operations."
        ]
      }
    ],
    "key": "33-05"
  },
  {
    "ata": "33-06",
    "title": "Taxi Light",
    "system": "LIGHTS",
    "page": "33-2",
    "pdfPage": 33,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "May be inoperative for day operations."
        ]
      },
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": true,
        "procedures": "",
        "remarks": [
          "May be inoperative for night operations provided the Nose Landing Light is operative."
        ]
      }
    ],
    "key": "33-06"
  },
  {
    "ata": "33-07",
    "title": "Wing Ice Light",
    "system": "LIGHTS",
    "page": "33-2",
    "pdfPage": 33,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "-",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "May be inoperative provided a portable lamp/light of adequate capacity for wing and/or control surface inspection is available for night operations in icing conditions."
        ]
      }
    ],
    "key": "33-07"
  },
  {
    "ata": "33-08",
    "title": "Wing Landing Lights",
    "system": "LIGHTS",
    "page": "33-2",
    "pdfPage": 33,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "2",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "May be inoperative for day operations."
        ]
      },
      {
        "category": "C",
        "installed": "2",
        "required": "0",
        "explicitOr": true,
        "procedures": "",
        "remarks": [
          "May be inoperative for night operations provided Nose Landing Light is operative."
        ]
      }
    ],
    "key": "33-08"
  },
  {
    "ata": "33-09",
    "title": "Nose Landing Light",
    "system": "LIGHTS",
    "page": "33-2",
    "pdfPage": 33,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "May be inoperative for day operations."
        ]
      },
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": true,
        "procedures": "",
        "remarks": [
          "May be inoperative for night operations provided wing landing lights are operative."
        ]
      }
    ],
    "key": "33-09"
  },
  {
    "ata": "34-01",
    "title": "Weather Radar/ Thunderstorm Detection Equipment",
    "system": "NAVIGATION",
    "page": "34-1",
    "pdfPage": 34,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "As required by FAR."
        ]
      }
    ],
    "key": "34-01"
  },
  {
    "ata": "34-02",
    "title": "Navigation Equipment (VOR/ILS Loran, Omega/VLF, INS, Doppler, RNAV, GPS)",
    "system": "NAVIGATION",
    "page": "34-1",
    "pdfPage": 34,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "-",
        "required": "-",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "As required by FAR."
        ]
      }
    ],
    "key": "34-02"
  },
  {
    "ata": "34-03",
    "title": "ATC Transponders and Automatic Altitude Reporting Systems",
    "system": "NAVIGATION",
    "page": "34-1",
    "pdfPage": 34,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "D",
        "installed": "-",
        "required": "-",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "Any in excess of those required by FAR may be inoperative."
        ]
      }
    ],
    "key": "34-03"
  },
  {
    "ata": "34-04",
    "title": "Marker Beacons",
    "system": "NAVIGATION",
    "page": "34-1",
    "pdfPage": 34,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "2",
        "required": "-",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "May be inoperative provided approach procedure does not require its use."
        ]
      }
    ],
    "key": "34-04"
  },
  {
    "ata": "34-05",
    "title": "Radar Altimeter",
    "system": "NAVIGATION",
    "page": "34-1",
    "pdfPage": 34,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": []
      }
    ],
    "key": "34-05"
  },
  {
    "ata": "34-04",
    "title": "Altitude Encoder",
    "system": "NAVIGATION",
    "page": "34-1",
    "pdfPage": 34,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": null,
        "installed": null,
        "required": null,
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "Combined with ATA 34-3."
        ]
      }
    ],
    "key": "34-04:2"
  },
  {
    "ata": "34-07",
    "title": "Altitude Alerter",
    "system": "NAVIGATION",
    "page": "34-1",
    "pdfPage": 34,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": []
      }
    ],
    "key": "34-07"
  },
  {
    "ata": "34-08",
    "title": "DME",
    "system": "NAVIGATION",
    "page": "34-1",
    "pdfPage": 34,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "2",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "As required by FAR."
        ]
      }
    ],
    "key": "34-08"
  },
  {
    "ata": "34-09",
    "title": "ADF",
    "system": "NAVIGATION",
    "page": "34-1",
    "pdfPage": 34,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "As required by FAR."
        ]
      }
    ],
    "key": "34-09"
  },
  {
    "ata": "34-10",
    "title": "Sensor Display Unit (SDU)",
    "system": "NAVIGATION",
    "page": "34-1",
    "pdfPage": 34,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "B",
        "installed": "2",
        "required": "1",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "Right side may be inoperative."
        ]
      }
    ],
    "key": "34-10"
  },
  {
    "ata": "34-11",
    "title": "Flight Management System",
    "system": "NAVIGATION",
    "page": "34-1",
    "pdfPage": 34,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": []
      }
    ],
    "key": "34-11"
  },
  {
    "ata": "34-12",
    "title": "Nonstabilized Magnetic Compass",
    "system": "NAVIGATION",
    "page": "34-2",
    "pdfPage": 35,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "B",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "May be inoperative provided any combination of three gyro or INS (IRU) stabilized compass systems are operative."
        ]
      },
      {
        "category": "B",
        "installed": "1",
        "required": "0",
        "explicitOr": true,
        "procedures": "",
        "remarks": [
          "May be inoperative provided:",
          "a) Any combination of two stabilized gyro or INS stabilized compass systems are operative and",
          "b) Aircraft is operated with dual independent navigation capability and under positive radar control by ATC on the enroute portion of the flight."
        ]
      },
      {
        "category": "B",
        "installed": "1",
        "required": "0",
        "explicitOr": true,
        "procedures": "",
        "remarks": [
          "May be inoperative for flights that are entirely within areas of magnetic unreliability provided at least two stabilized directional gyro systems are installed, operative, and used in conjunction with approved free gyro navigation techniques."
        ]
      }
    ],
    "key": "34-12"
  },
  {
    "ata": "34-13",
    "title": "Traffic Alert Collision Avoidance System (TCAS I)",
    "system": "NAVIGATION",
    "page": "34-3",
    "pdfPage": 36,
    "optional": true,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "(M)",
        "remarks": [
          "May be inoperative provided the system is deactivated and secured."
        ]
      }
    ],
    "key": "34-13"
  },
  {
    "ata": "34-14",
    "title": "Traffic Alert Collision Avoidance System (TCAS 2)",
    "system": "NAVIGATION",
    "page": "34-3",
    "pdfPage": 36,
    "optional": true,
    "scope": "",
    "options": [],
    "key": "34-14"
  },
  {
    "ata": "34-14(1)",
    "title": "Traffic Alert Collision Avoidance System (TCAS 2) · TCAS System",
    "system": "NAVIGATION",
    "page": "34-3",
    "pdfPage": 36,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "-",
        "required": "0",
        "explicitOr": false,
        "procedures": "(M)",
        "remarks": [
          "May be inoperative provided the system is deactivated and secured."
        ]
      }
    ],
    "key": "34-14(1)"
  },
  {
    "ata": "34-14(2)",
    "title": "Traffic Alert Collision Avoidance System (TCAS 2) · Combined TA and RA Dual Displays",
    "system": "NAVIGATION",
    "page": "34-3",
    "pdfPage": 36,
    "optional": true,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "2",
        "required": "1",
        "explicitOr": false,
        "procedures": "(O)",
        "remarks": [
          "One may be inoperative on the non-flying pilot side provided:",
          "a) TA and RA elements and audio functions are operative on flying pilot side and",
          "b) TA and RA display indications are visible to the non-flying pilot."
        ]
      }
    ],
    "key": "34-14(2)"
  },
  {
    "ata": "34-14(3)",
    "title": "Traffic Alert Collision Avoidance System (TCAS 2) · Resolution Advisory (RA) Display System(s)",
    "system": "NAVIGATION",
    "page": "34-3",
    "pdfPage": 36,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "2",
        "required": "1",
        "explicitOr": false,
        "procedures": "(O)",
        "remarks": [
          "One may be inoperative on non-flying pilot side."
        ]
      },
      {
        "category": "C",
        "installed": "-",
        "required": "0",
        "explicitOr": false,
        "procedures": "(O)",
        "remarks": [
          "May be inoperative provided:",
          "a) All Traffic Alert (TA) display elements and voice command audio functions are operative and"
        ]
      }
    ],
    "key": "34-14(3)"
  },
  {
    "ata": "34-14(4)",
    "title": "Traffic Alert Collision Avoidance System (TCAS 2) · TA Display System(s)",
    "system": "NAVIGATION",
    "page": "34-3",
    "pdfPage": 36,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "-",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "May be inoperative provided all installed RA display and audio functions are operative."
        ]
      }
    ],
    "key": "34-14(4)"
  },
  {
    "ata": "34-15",
    "title": "Ground Proximity Warning System",
    "system": "NAVIGATION",
    "page": "34-4",
    "pdfPage": 37,
    "optional": true,
    "scope": "",
    "options": [],
    "key": "34-15"
  },
  {
    "ata": "34-15(1)",
    "title": "Ground Proximity Warning System · Modes 1-4",
    "system": "NAVIGATION",
    "page": "34-4",
    "pdfPage": 37,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "A",
        "installed": "-",
        "required": "0",
        "explicitOr": false,
        "procedures": "(O)",
        "remarks": [
          "May be inoperative provided:",
          "a) Alternate procedures are established, used and",
          "b) Repairs are made within two flight days."
        ]
      }
    ],
    "key": "34-15(1)"
  },
  {
    "ata": "34-15(2)",
    "title": "Ground Proximity Warning System · Test Mode",
    "system": "NAVIGATION",
    "page": "34-4",
    "pdfPage": 37,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "A",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": [
          "May be inoperative provided:",
          "a) GPWS is considered inoperative and",
          "b) Repairs are made within two flight days."
        ]
      }
    ],
    "key": "34-15(2)"
  },
  {
    "ata": "34-15(3)",
    "title": "Ground Proximity Warning System · Glideslope Deviation (Mode 5)",
    "system": "NAVIGATION",
    "page": "34-4",
    "pdfPage": 37,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "B",
        "installed": "2",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": []
      }
    ],
    "key": "34-15(3)"
  },
  {
    "ata": "34-15(4)",
    "title": "Ground Proximity Warning System · Advisory Callouts",
    "system": "NAVIGATION",
    "page": "34-4",
    "pdfPage": 37,
    "optional": true,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "-",
        "required": "0",
        "explicitOr": false,
        "procedures": "(O)",
        "remarks": [
          "May be inoperative provided alternate procedures are established and used."
        ]
      }
    ],
    "key": "34-15(4)"
  },
  {
    "ata": "34-15(5)",
    "title": "Ground Proximity Warning System · Windshear Mode",
    "system": "NAVIGATION",
    "page": "34-4",
    "pdfPage": 37,
    "optional": true,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "-",
        "required": "0",
        "explicitOr": false,
        "procedures": "(O)",
        "remarks": [
          "May be inoperative provided alternate procedures are established and used."
        ]
      }
    ],
    "key": "34-15(5)"
  },
  {
    "ata": "61-01",
    "title": "Propeller Synchrophaser",
    "system": "PROPELLERS",
    "page": "61-1",
    "pdfPage": 38,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": []
      }
    ],
    "key": "61-01"
  },
  {
    "ata": "61-02",
    "title": "Propeller Synchronization Display",
    "system": "PROPELLERS",
    "page": "61-1",
    "pdfPage": 38,
    "optional": false,
    "scope": "",
    "options": [
      {
        "category": "C",
        "installed": "1",
        "required": "0",
        "explicitOr": false,
        "procedures": "",
        "remarks": []
      }
    ],
    "key": "61-02"
  }
];
