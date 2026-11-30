import { ChecksheetTemplate, Workstation } from '../types';

export const INITIAL_CHECKSHETS: ChecksheetTemplate[] = [
  {
    id: 'tmpl-engine-assy',
    categoryKey: 'engine_assy',
    title: 'Engine Assembly Performance & Blowby Checksheet',
    group: 'Engine',
    modelFamilies: ['HD785-7', 'PC1250-8', 'PC2000-8', 'PC300-8', 'D85ESS-2', 'HM400-3'],
    version: 'v2.4-KOM',
    sections: [
      {
        name: 'Speed & Output Performance',
        items: [
          { id: 'low_idle_speed', label: 'Low Idle Speed', unit: 'RPM', type: 'number', min: 650, max: 750, standardText: 'Std: 650 - 750 RPM', required: true },
          { id: 'high_idle_speed', label: 'High Idle Speed', unit: 'RPM', type: 'number', min: 2000, max: 2150, standardText: 'Std: 2000 - 2150 RPM', required: true },
          { id: 'rated_output_power', label: 'Rated Output Power', unit: 'HP', type: 'number', min: 550, max: 1250, standardText: 'Min: ≥ 550 HP', required: true },
          { id: 'intake_manifold_boost_pressure', label: 'Intake Manifold Boost Pressure', unit: 'kPa', type: 'number', min: 140, max: 230, standardText: '', required: false },
        ]
      },
      {
        name: 'Thermal & Blowby Health',
        items: [
          { id: 'exhaust_gas_temp_avg', label: 'Exhaust Gas Temperature Avg', unit: '°C', type: 'number', min: 380, max: 620, standardText: 'Maks: ≤ 620 °C', required: true },
          { id: 'crankcase_blowby_pressure', label: 'Crankcase Blow-by Pressure', unit: 'kPa', type: 'number', min: 0.2, max: 2.8, standardText: 'Maks: ≤ 2.8 kPa', required: true }
        ]
      }
    ]
  },
  {
    id: 'tmpl-transmission',
    categoryKey: 'transmission',
    title: 'Torqflow Transmission Performance Checksheet',
    group: 'Power Train',
    modelFamilies: ['HD785-7', 'PC2000-8', 'D155A-6R', 'HM400-3'],
    version: 'v2.1-KOM',
    sections: [
      {
        name: 'Main & Modulating Pressure',
        items: [
          { id: 'main_relief_pressure', label: 'Main Relief Pressure', unit: 'MPa', type: 'number', min: 2.6, max: 3.2, standardText: 'Std: 2.6 - 3.2 MPa', required: true },
          { id: 'modulating_clutch_pressure', label: 'Clutch Engagement Modulating Pressure', unit: 'MPa', type: 'number', min: 1.8, max: 2.4, standardText: 'Std: 1.8 - 2.4 MPa', required: true },
          { id: 'lubrication_pressure', label: 'Transmission Lubrication Pressure', unit: 'MPa', type: 'number', min: 0.12, max: 0.35, standardText: 'Std: 0.12 - 0.35 MPa', required: true }
        ]
      },
      {
        name: 'Speed & Gear Shifting Verification',
        items: [
          { id: 'forward_reverse_shift_delay', label: 'Forward/Reverse Shift Response Delay', unit: 's', type: 'number', min: 0.5, max: 1.8, standardText: 'Maks: ≤ 1.8 s', required: true },
          { id: 'clutch_internal_leakage', label: 'Clutch Internal Leakage Flow', unit: 'L/min', type: 'number', min: 0.5, max: 4.5, standardText: 'Maks: ≤ 4.5 L/min', required: true }
        ]
      }
    ]
  },
  {
    id: 'tmpl-torque-converter',
    categoryKey: 'torque_converter',
    title: 'Torque Converter Performance Checksheet',
    group: 'Power Train',
    modelFamilies: ['WA500-6', 'PC2000-8', 'HD785-7', 'D155A-6R'],
    version: 'v1.9-KOM',
    sections: [
      {
        name: 'Pressure & Stall Test',
        items: [
          { id: 'tc_inlet_relief_pressure', label: 'TC Inlet Relief Pressure', unit: 'MPa', type: 'number', min: 0.85, max: 1.15, standardText: 'Std: 0.85 - 1.15 MPa', required: true },
          { id: 'tc_outlet_relief_pressure', label: 'TC Outlet Relief Pressure', unit: 'MPa', type: 'number', min: 0.35, max: 0.55, standardText: 'Std: 0.35 - 0.55 MPa', required: true },
          { id: 'stall_speed_rpm', label: 'Converter Stall Speed', unit: 'RPM', type: 'number', min: 1450, max: 1650, standardText: 'Std: 1450 - 1650 RPM', required: true }
        ]
      },
      {
        name: 'Thermal & Lock-up Health',
        items: [
          { id: 'lockup_clutch_pressure', label: 'Lock-Up Clutch Engagement Pressure', unit: 'MPa', type: 'number', min: 1.4, max: 1.8, standardText: 'Std: 1.4 - 1.8 MPa', required: false },
          { id: 'operating_oil_temp', label: 'Operating Oil Temperature', unit: '°C', type: 'number', min: 70, max: 105, standardText: 'Std: 70 - 105 °C', required: true }
        ]
      }
    ]
  },
  {
    id: 'tmpl-main-hydraulic-pump',
    categoryKey: 'hydraulic_pump',
    title: 'Main Hydraulic Pump Flow & Pressure Checksheet',
    group: 'Power Train',
    modelFamilies: ['HPV95', 'HPV165', 'HM400-3', 'GD535-5'],
    version: 'v2.0-KOM',
    sections: [
      {
        name: 'Displacement & Relief Pressure',
        items: [
          { id: 'max_discharge_flow_rate', label: 'Max Discharge Flow Rate @ Rated RPM', unit: 'L/min', type: 'number', min: 210, max: 480, standardText: 'Std: 210 - 480 L/min', required: true },
          { id: 'main_circuit_relief_pressure', label: 'Main Circuit Relief Pressure', unit: 'MPa', type: 'number', min: 31.4, max: 37.3, standardText: 'Std: 31.4 - 37.3 MPa', required: true },
          { id: 'ls_differential_pressure', label: 'LS Differential Pressure (Unload)', unit: 'MPa', type: 'number', min: 1.8, max: 2.6, standardText: 'Std: 1.8 - 2.6 MPa', required: true }
        ]
      },
      {
        name: 'Drain Flow & Volumetric Efficiency',
        items: [
          { id: 'case_drain_leakage_rate', label: 'Case Drain Leakage Rate', unit: 'L/min', type: 'number', min: 2.0, max: 18.0, standardText: 'Maks: ≤ 18.0 L/min', required: true },
          { id: 'volumetric_efficiency', label: 'Volumetric Efficiency', unit: '%', type: 'number', min: 92.0, max: 100.0, standardText: 'Min: ≥ 92.0 %', required: true }
        ]
      }
    ]
  },
  {
    id: 'tmpl-final-drive',
    categoryKey: 'final_drive',
    title: 'Axle & Final Drive Testing Checksheet',
    group: 'Power Train',
    modelFamilies: ['PC2000-8', 'PC300-8', 'HD785-7'],
    version: 'v1.8-KOM',
    sections: [
      {
        name: 'Brake Pressure',
        items: [
          { id: 'parking_brake_release_pressure_set', label: 'Parking Brake Release Pressure – Set', unit: 'kg/cm²', type: 'number', min: 85, max: 100, standardText: 'Std: 85 - 100 kg/cm²', required: true },
          { id: 'parking_brake_release_pressure_drop', label: 'Parking Brake Release Pressure – Drop', unit: 'kg/cm²', type: 'number', min: 0, max: 8, standardText: 'Maks: ≤ 8 kg/cm²', required: true },
          { id: 'service_brake_release_pressure_set', label: 'Service Brake Release Pressure – Set', unit: 'kg/cm²', type: 'number', min: 93, max: 107, standardText: 'Std: 93 - 107 kg/cm²', required: true },
          { id: 'service_brake_release_pressure_drop', label: 'Service Brake Release Pressure – Drop', unit: 'kg/cm²', type: 'number', min: 0, max: 6, standardText: 'Maks: ≤ 6 kg/cm²', required: true },
          { id: 'brake_cooling_pressure', label: 'Brake Cooling Pressure', unit: 'kg/cm²', type: 'number', min: 1, max: 6, standardText: 'Std: 1 - 6 kg/cm²', required: true }
        ]
      },
      {
        name: 'Drag Torque and Temperature',
        items: [
          { id: 'drag_torque', label: 'Drag Torque', unit: 'Nm', type: 'number', min: 196, max: 637, standardText: 'Std: 196 - 637 Nm', required: true },
          { id: 'temperature', label: 'Housing Running Temperature', unit: '°C', type: 'number', min: 50, max: 85, standardText: 'Std: 50 - 85 °C', required: true }
        ]
      }
    ]
  },
  {
    id: 'tmpl-differential',
    categoryKey: 'differential',
    title: 'Differential Assembly Backlash & Tooth Contact',
    group: 'Power Train',
    modelFamilies: ['D155A-6R', 'HD785-7', 'D375A-6'],
    version: 'v1.5-KOM',
    sections: [
      {
        name: 'Backlash & Preload',
        items: [
          { id: 'pinion_gear_backlash', label: 'Pinion & Bevel Gear Backlash', unit: 'mm', type: 'number', min: 0.25, max: 0.40, standardText: 'Std: 0.25 - 0.40 mm', required: true },
          { id: 'pinion_bearing_preload_torque', label: 'Pinion Bearing Starting Preload Torque', unit: 'Nm', type: 'number', min: 2.9, max: 4.9, standardText: 'Std: 2.9 - 4.9 Nm', required: true }
        ]
      },
      {
        name: 'Rotation & Tooth Contact',
        items: [
          { id: 'differential_lock_engagement', label: 'Diff-Lock Engagement Smoothness', unit: '', type: 'boolean', standardText: 'Must engage/disengage without binding', required: true },
          { id: 'tooth_contact_pattern', label: 'Bevel Gear Tooth Contact Area', unit: '%', type: 'number', min: 65, max: 100, standardText: 'Min: ≥ 65 % center contact', required: true }
        ]
      }
    ]
  },
  {
    id: 'tmpl-cylinder-head',
    categoryKey: 'cylinder_head',
    title: 'Cylinder Head Leak & Valve Seat Checksheet',
    group: 'Engine',
    modelFamilies: ['WA500-6', 'PC1250-8', 'HD785-7'],
    version: 'v1.4-KOM',
    sections: [
      {
        name: 'Hydraulic & Pneumatic Pressure Leakage',
        items: [
          { id: 'water_jacket_hydraulic_leak_test', label: 'Water Jacket Test @ 0.4 MPa / 3 min', unit: 'MPa', type: 'number', min: 0.38, max: 0.45, standardText: 'Hold ≥ 0.38 MPa, Zero Leak', required: true },
          { id: 'valve_seat_vacuum_seal', label: 'Intake/Exhaust Valve Seat Vacuum Seal', unit: 'kPa', type: 'number', min: 75, max: 100, standardText: 'Hold ≥ 75 kPa vacuum', required: true },
          { id: 'surface_warpage', label: 'Bottom Deck Surface Flatness Warpage', unit: 'mm', type: 'number', min: 0.00, max: 0.08, standardText: 'Maks: ≤ 0.08 mm', required: true }
        ]
      }
    ]
  },
  {
    id: 'tmpl-water-pump',
    categoryKey: 'water_pump',
    title: 'Water Pump Flow & Dynamic Seal Test',
    group: 'Engine',
    modelFamilies: ['HD785-7', 'PC1250-8', 'PC300-8'],
    version: 'v1.3-KOM',
    sections: [
      {
        name: 'Discharge Flow & Impeller Integrity',
        items: [
          { id: 'discharge_pressure_rated_rpm', label: 'Discharge Pressure @ 2000 RPM', unit: 'kPa', type: 'number', min: 90, max: 160, standardText: 'Std: 90 - 160 kPa', required: true },
          { id: 'mechanical_seal_weep_leakage', label: 'Mechanical Seal Weep Hole Leakage', unit: 'drops/min', type: 'number', min: 0, max: 3, standardText: 'Maks: ≤ 3 drops/min', required: true },
          { id: 'bearing_shaft_play', label: 'Shaft Radial & Axial Play', unit: 'mm', type: 'number', min: 0.01, max: 0.05, standardText: 'Maks: ≤ 0.05 mm', required: true }
        ]
      }
    ]
  },
  {
    id: 'tmpl-fuel-injection-pump',
    categoryKey: 'fuel_injection_pump',
    title: 'Common Rail High Pressure Fuel Supply Pump Checksheet',
    group: 'Engine',
    modelFamilies: ['HD785-7', 'GD535-5', 'HM400-3'],
    version: 'v2.2-KOM',
    sections: [
      {
        name: 'Rail Pressure & Delivery Quantity',
        items: [
          { id: 'feed_pump_transfer_pressure', label: 'Feed Pump Transfer Pressure', unit: 'kPa', type: 'number', min: 180, max: 320, standardText: 'Std: 180 - 320 kPa', required: true },
          { id: 'high_pressure_rail_delivery', label: 'High Pressure Delivery @ 1800 RPM', unit: 'MPa', type: 'number', min: 120, max: 185, standardText: 'Std: 120 - 185 MPa', required: true },
          { id: 'suction_control_valve_current', label: 'Suction Control Valve (SCV) Drive Current', unit: 'mA', type: 'number', min: 450, max: 1600, standardText: 'Std: 450 - 1600 mA', required: true }
        ]
      }
    ]
  },
  {
    id: 'tmpl-turbocharger',
    categoryKey: 'turbocharger',
    title: 'Turbocharger Dynamic Balance & Boost Pressure',
    group: 'Engine',
    modelFamilies: ['WA500-6', 'PC1250-8', 'HD785-7'],
    version: 'v1.7-KOM',
    sections: [
      {
        name: 'Clearances & Rotor Health',
        items: [
          { id: 'compressor_wheel_axial_play', label: 'Rotor Shaft Axial End Play', unit: 'mm', type: 'number', min: 0.03, max: 0.09, standardText: 'Std: 0.03 - 0.09 mm', required: true },
          { id: 'compressor_wheel_radial_play', label: 'Rotor Shaft Radial Clearance', unit: 'mm', type: 'number', min: 0.08, max: 0.16, standardText: 'Std: 0.08 - 0.16 mm', required: true },
          { id: 'wastegate_actuator_opening_pressure', label: 'Wastegate Actuator Opening Pressure', unit: 'kPa', type: 'number', min: 110, max: 145, standardText: 'Std: 110 - 145 kPa', required: true }
        ]
      }
    ]
  },
  {
    id: 'tmpl-steering-brake-valve',
    categoryKey: 'steering_brake_valve',
    title: 'Steering & Brake Valve Modulation Checksheet',
    group: 'Power Train',
    modelFamilies: ['HD785-7', 'HM400-3', 'GD535-5'],
    version: 'v1.4-KOM',
    sections: [
      {
        name: 'Modulated Pressure Curves',
        items: [
          { id: 'brake_accumulator_charging_cutin', label: 'Accumulator Cut-in Pressure', unit: 'MPa', type: 'number', min: 12.0, max: 14.5, standardText: 'Std: 12.0 - 14.5 MPa', required: true },
          { id: 'brake_accumulator_charging_cutout', label: 'Accumulator Cut-out Pressure', unit: 'MPa', type: 'number', min: 18.0, max: 21.0, standardText: 'Std: 18.0 - 21.0 MPa', required: true },
          { id: 'pedal_full_stroke_brake_pressure', label: 'Full Stroke Treadle Valve Brake Pressure', unit: 'MPa', type: 'number', min: 5.8, max: 7.2, standardText: 'Std: 5.8 - 7.2 MPa', required: true }
        ]
      }
    ]
  },
  {
    id: 'tmpl-hydraulic-cylinder',
    categoryKey: 'hydraulic_cylinder',
    title: 'Hydraulic Cylinder Proof Pressure & Internal Leak',
    group: 'Engine',
    modelFamilies: ['D85ESS-2', 'WA500-6', 'PC300-8', 'PC2000-8'],
    version: 'v1.6-KOM',
    sections: [
      {
        name: 'Proof Pressure & Seal Test',
        items: [
          { id: 'hydraulic_proof_test_pressure', label: 'Proof Test Pressure (End Stroke)', unit: 'MPa', type: 'number', min: 38.0, max: 42.0, standardText: 'Hold ≥ 38.0 MPa for 5 min', required: true },
          { id: 'piston_seal_internal_bypass_leak', label: 'Piston Seal Internal Bypass Leak', unit: 'cc/min', type: 'number', min: 0.0, max: 8.0, standardText: 'Maks: ≤ 8.0 cc/min', required: true },
          { id: 'rod_gland_seal_external_leak', label: 'Rod Gland External Leakage', unit: '', type: 'boolean', standardText: 'Zero external oil film drops permitted', required: true }
        ]
      }
    ]
  },
  {
    id: 'tmpl-travel-swing-motor',
    categoryKey: 'travel_swing_motor',
    title: 'Travel & Swing Motor Efficiency Checksheet',
    group: 'Power Train',
    modelFamilies: ['PC300-8', 'PC1250-8', 'PC2000-8'],
    version: 'v1.5-KOM',
    sections: [
      {
        name: 'Relief & Mechanical Braking',
        items: [
          { id: 'motor_relief_valve_pressure', label: 'Crossover Relief Valve Pressure', unit: 'MPa', type: 'number', min: 28.5, max: 32.5, standardText: 'Std: 28.5 - 32.5 MPa', required: true },
          { id: 'parking_brake_holding_torque', label: 'Mechanical Parking Brake Holding Torque', unit: 'kNm', type: 'number', min: 4.2, max: 8.5, standardText: 'Min: ≥ 4.2 kNm', required: true },
          { id: 'case_drain_leakage_flow', label: 'Motor Case Drain Leakage Flow', unit: 'L/min', type: 'number', min: 1.0, max: 9.0, standardText: 'Maks: ≤ 9.0 L/min', required: true }
        ]
      }
    ]
  },
  {
    id: 'tmpl-control-valve',
    categoryKey: 'control_valve',
    title: 'Main Hydraulic Control Valve Spool Checksheet',
    group: 'Power Train',
    modelFamilies: ['PC300-8', 'PC2000-8', 'WA500-6'],
    version: 'v1.7-KOM',
    sections: [
      {
        name: 'Spool Leakage & Overload Relief',
        items: [
          { id: 'main_port_overload_relief_pressure', label: 'Port Overload Relief Valve Setting', unit: 'MPa', type: 'number', min: 36.5, max: 39.5, standardText: 'Std: 36.5 - 39.5 MPa', required: true },
          { id: 'spool_internal_oil_leakage', label: 'Spool Neutral Leakage Rate', unit: 'cc/min', type: 'number', min: 5, max: 45, standardText: 'Maks: ≤ 45 cc/min', required: true },
          { id: 'pilot_actuation_smoothness', label: 'Pilot Spool Full Shift Response', unit: '', type: 'boolean', standardText: 'Smooth actuation without sticking', required: true }
        ]
      }
    ]
  },
  {
    id: 'tmpl-oil-pump',
    categoryKey: 'oil_pump',
    title: 'Engine Lubricating & Scavenging Pump Checksheet',
    group: 'Engine',
    modelFamilies: ['HD785-7', 'PC1250-8', 'D155A-6R'],
    version: 'v1.3-KOM',
    sections: [
      {
        name: 'Discharge Flow & Regulator Valve',
        items: [
          { id: 'lube_delivery_flow_rate', label: 'Lube Oil Delivery Flow @ 1800 RPM', unit: 'L/min', type: 'number', min: 95, max: 175, standardText: 'Std: 95 - 175 L/min', required: true },
          { id: 'regulator_valve_opening_pressure', label: 'Oil Pressure Regulator Opening', unit: 'MPa', type: 'number', min: 0.55, max: 0.72, standardText: 'Std: 0.55 - 0.72 MPa', required: true }
        ]
      }
    ]
  }
];

export const INITIAL_WORKSTATIONS: Workstation[] = [
  {
    id: 'ws-spv',
    code: 'SPV',
    name: 'QC Supervisor',
    category: 'Command & Governance',
    roleTag: 'QC-SUPERVISOR',
    description: 'Akses kontrol otorisasi QA, audit kepatuhan & konfigurasi master data.',
    compatibleGroups: ['Engine', 'Power Train'],
    status: 'Idle'
  },
  {
    id: 'ws-qm',
    code: 'QM',
    name: 'Quality Master',
    category: 'Command & Governance',
    roleTag: 'QC-MASTER',
    description: 'Konfigurasi checksheet, batas toleransi & standarisasi QA engineering.',
    compatibleGroups: ['Engine', 'Power Train'],
    status: 'Idle'
  },
  {
    id: 'ws-d1',
    code: 'D1',
    name: 'Dyno 1',
    category: 'Engine Dynamometer Bays',
    roleTag: 'OPR-DYNO-1',
    description: 'Uji performa daya, torsi, temperatur gas buang, dan tekanan blowby mesin.',
    compatibleGroups: ['Engine'],
    status: 'Testing',
    activeJoId: '2410007263'
  },
  {
    id: 'ws-d2',
    code: 'D2',
    name: 'Dyno 2',
    category: 'Engine Dynamometer Bays',
    roleTag: 'OPR-DYNO-2',
    description: 'Uji performa engine dynamometer kapasitas menengah-tinggi (SAA6D140, SAA6D170).',
    compatibleGroups: ['Engine'],
    status: 'Testing',
    activeJoId: '2410007258'
  },
  {
    id: 'ws-d3',
    code: 'D3',
    name: 'Dyno 3',
    category: 'Engine Dynamometer Bays',
    roleTag: 'OPR-DYNO-3',
    description: 'Bay uji engine daya ekstra tinggi (V12 SAA12V140 & V16 komatsu).',
    compatibleGroups: ['Engine'],
    status: 'Idle'
  },
  {
    id: 'ws-tb-cyl',
    code: 'TB-CYL',
    name: 'Bench Cyl (Cylinder)',
    category: 'Engine Dynamometer Bays',
    roleTag: 'OPR-BENCH-CYL',
    description: 'Bay uji hidrolik silinder engine, proof test pressure & internal bypass leak seal.',
    compatibleGroups: ['Engine'],
    status: 'Idle'
  },
  {
    id: 'ws-glt-e',
    code: 'GLT-E',
    name: 'GLT Engine Gate',
    category: 'GLT Inspection Gates',
    roleTag: 'OPR-GLT-E',
    description: 'Gerbang pemeriksaan kebocoran awal (Fuel, Water, Oil, Combustion) komponen mesin.',
    compatibleGroups: ['Engine'],
    status: 'Testing'
  },
  {
    id: 'ws-glt-pt',
    code: 'GLT-PT',
    name: 'GLT Power Train',
    category: 'GLT Inspection Gates',
    roleTag: 'OPR-GLT-PT',
    description: 'Gerbang pemeriksaan awal power train sebelum dialokasikan ke bench testing.',
    compatibleGroups: ['Power Train'],
    status: 'Testing'
  },
  {
    id: 'ws-tb1',
    code: 'TB1',
    name: 'Bench 1 (Transmission)',
    category: 'Power Train & Bench Stations',
    roleTag: 'OPR-BENCH-1',
    description: 'Uji transmisi Torqflow, modulating valve response, clutch engagement & relief pressure.',
    compatibleGroups: ['Power Train'],
    status: 'Testing',
    activeJoId: '2410007252'
  },
  {
    id: 'ws-tb2',
    code: 'TB2',
    name: 'Bench 2 (Torque Converter)',
    category: 'Power Train & Bench Stations',
    roleTag: 'OPR-BENCH-2',
    description: 'Uji stall speed, inlet/outlet relief, dan lock-up clutch torque converter.',
    compatibleGroups: ['Power Train'],
    status: 'Idle'
  },
  {
    id: 'ws-tb3',
    code: 'TB3',
    name: 'Bench 3 (PPM)',
    category: 'Power Train & Bench Stations',
    roleTag: 'OPR-BENCH-PPM',
    description: 'Uji pompa piston utama (PPM - Piston Pump & Motor), flow rate discharge & relief pressure.',
    compatibleGroups: ['Power Train'],
    status: 'Testing',
    activeJoId: '2410007262'
  },
  {
    id: 'ws-mb',
    code: 'MB',
    name: 'Mobile Bench',
    category: 'Power Train & Bench Stations',
    roleTag: 'OPR-BENCH-MOB',
    description: 'Bench pengujian portabel / bypass untuk overflow beban uji hidrolik dan katup.',
    compatibleGroups: ['Engine', 'Power Train'],
    status: 'Idle'
  }
];

export const INITIAL_JOB_ORDERS = [
  // --- IN GLT (6 jobs matching Screenshot 32 & 30) ---
  {
    id: '2410007283',
    joNumber: '2410007283',
    group: 'Engine' as const,
    componentName: 'Engine Assy',
    model: 'PC300-8',
    serialNumber: 'SAA6D114E-3-33219',
    customer: 'PT Kaltim Prima Coal',
    assembler: 'Rina',
    status: 'In GLT' as const,
    gltStatus: 'Pending' as const,
    performanceStatus: 'Waiting' as const,
    assignedStation: null,
    assignedStationCode: null,
    queueOrder: 1,
    priority: 'Normal' as const,
    receiveDate: '2026-10-18T20:06:00.000Z',
    assemblyDate: '2026-10-18T19:06:00.000Z',
    notes: 'Engine Line'
  },
  {
    id: '2410007279',
    joNumber: '2410007279',
    group: 'Engine' as const,
    componentName: 'Fuel Injection Pump',
    model: 'GD535-5',
    serialNumber: 'HP3-294000-049',
    customer: 'PT Berau Coal',
    assembler: 'Agus',
    status: 'In GLT' as const,
    gltStatus: 'Pending' as const,
    performanceStatus: 'Waiting' as const,
    assignedStation: null,
    assignedStationCode: null,
    queueOrder: 2,
    priority: 'Normal' as const,
    receiveDate: '2026-10-19T15:06:00.000Z',
    assemblyDate: '2026-10-19T14:06:00.000Z',
    notes: 'Engine Line'
  },
  {
    id: '2410007282',
    joNumber: '2410007282',
    group: 'Engine' as const,
    componentName: 'Engine Assy',
    model: 'PC2000-8',
    serialNumber: 'SAA12V140E-3-1994',
    customer: 'PT Bukit Asam',
    assembler: 'Rina',
    status: 'In GLT' as const,
    gltStatus: 'Pending' as const,
    performanceStatus: 'Waiting' as const,
    assignedStation: null,
    assignedStationCode: null,
    queueOrder: 3,
    priority: 'Normal' as const,
    receiveDate: '2026-10-19T16:06:00.000Z',
    assemblyDate: '2026-10-19T15:06:00.000Z',
    notes: 'Engine Line'
  },
  {
    id: '2410007275',
    joNumber: '2410007275',
    group: 'Engine' as const,
    componentName: 'Cylinder Head',
    model: 'WA500-6',
    serialNumber: 'CH-WA500-104',
    customer: 'PT Pamapersada Nusantara',
    assembler: 'Yanto',
    status: 'In GLT' as const,
    gltStatus: 'Pending' as const,
    performanceStatus: 'Waiting' as const,
    assignedStation: null,
    assignedStationCode: null,
    queueOrder: 4,
    priority: 'Normal' as const,
    receiveDate: '2026-10-20T11:06:00.000Z',
    assemblyDate: '2026-10-20T10:06:00.000Z',
    notes: 'Engine Line'
  },
  {
    id: '2410007285',
    joNumber: '2410007285',
    group: 'Engine' as const,
    componentName: 'Fuel Injection Pump',
    model: 'HM400-3',
    serialNumber: 'HP4-294000-881',
    customer: 'PT Vale Indonesia',
    assembler: 'Yanto',
    status: 'In GLT' as const,
    gltStatus: 'Pending' as const,
    performanceStatus: 'Waiting' as const,
    assignedStation: null,
    assignedStationCode: null,
    queueOrder: 5,
    priority: 'Urgent' as const,
    receiveDate: '2026-10-23T05:06:00.000Z',
    assemblyDate: '2026-10-23T04:06:00.000Z'
  },
  {
    id: '2410007251',
    joNumber: '2410007251',
    group: 'Engine' as const,
    componentName: 'Engine Assy',
    model: 'HD785-7',
    serialNumber: 'SAA12V140E-3-10842',
    customer: 'PT Kaltim Prima Coal',
    assembler: 'Budi',
    status: 'In GLT' as const,
    gltStatus: 'Pending' as const,
    performanceStatus: 'Waiting' as const,
    assignedStation: null,
    assignedStationCode: null,
    queueOrder: 6,
    priority: 'Normal' as const,
    receiveDate: '2026-10-23T12:36:00.000Z',
    assemblyDate: '2026-10-23T12:06:00.000Z',
    notes: 'Standard remanufacturing overhaul with new cylinder liner and piston kit'
  },

  // --- IN PERFORMANCE (7 jobs matching Screenshot 29, 21, 30) ---
  {
    id: '2410007263',
    joNumber: '2410007263',
    group: 'Engine' as const,
    componentName: 'Engine Assy',
    model: 'PC1250-8',
    serialNumber: 'SAA6D170E-5-44219',
    customer: 'PT Bukit Asam',
    assembler: 'Agus',
    status: 'In Performance' as const,
    gltStatus: 'GOOD' as const,
    performanceStatus: 'Ongoing' as const,
    assignedStation: 'Dyno 1',
    assignedStationCode: 'D1',
    queueOrder: 2,
    priority: 'Urgent' as const,
    receiveDate: '2026-10-23T10:36:00.000Z',
    assemblyDate: '2026-10-23T10:06:00.000Z',
    gltFinishDate: '2026-10-23T12:36:00.000Z',
    notes: 'Final dynotest verification'
  },
  {
    id: '2410007255',
    joNumber: '2410007255',
    group: 'Engine' as const,
    componentName: 'Engine Assy',
    model: 'HD785-7',
    serialNumber: 'SAA12V140E-3-10855',
    customer: 'PT Kaltim Prima Coal',
    assembler: 'Budi',
    status: 'In Performance' as const,
    gltStatus: 'GOOD' as const,
    performanceStatus: 'Waiting' as const,
    assignedStation: 'Dyno 1',
    assignedStationCode: 'D1',
    queueOrder: 1,
    priority: 'Normal' as const,
    receiveDate: '2026-10-22T01:06:00.000Z',
    assemblyDate: '2026-10-22T00:06:00.000Z',
    gltFinishDate: '2026-10-22T01:06:00.000Z'
  },
  {
    id: '2410007274',
    joNumber: '2410007274',
    group: 'Engine' as const,
    componentName: 'Water Pump',
    model: 'HD785-7',
    serialNumber: 'WP-HD785-883',
    customer: 'PT Adaro Indonesia',
    assembler: 'Budi',
    status: 'In Performance' as const,
    gltStatus: 'GOOD' as const,
    performanceStatus: 'Waiting' as const,
    assignedStation: 'Dyno 1',
    assignedStationCode: 'D1',
    queueOrder: 3,
    priority: 'Normal' as const,
    receiveDate: '2026-10-23T11:06:00.000Z',
    assemblyDate: '2026-10-23T10:06:00.000Z',
    gltFinishDate: '2026-10-23T13:36:00.000Z'
  },
  {
    id: '2410007258',
    joNumber: '2410007258',
    group: 'Engine' as const,
    componentName: 'Fuel Injection Pump',
    model: 'HD785-7',
    serialNumber: 'HP0-294000-093',
    customer: 'PT Kideco Jaya Agung',
    assembler: 'Budi',
    status: 'In Performance' as const,
    gltStatus: 'GOOD' as const,
    performanceStatus: 'Waiting' as const,
    assignedStation: 'Dyno 2',
    assignedStationCode: 'D2',
    queueOrder: 1,
    priority: 'Normal' as const,
    receiveDate: '2026-10-23T10:06:00.000Z',
    assemblyDate: '2026-10-23T09:06:00.000Z',
    gltFinishDate: '2026-10-23T11:45:00.000Z'
  },
  {
    id: '2410007259',
    joNumber: '2410007259',
    group: 'Engine' as const,
    componentName: 'Turbocharger',
    model: 'WA500-6',
    serialNumber: 'TB-WA500-512',
    customer: 'PT Pamapersada Nusantara',
    assembler: 'Agus',
    status: 'In Performance' as const,
    gltStatus: 'GOOD' as const,
    performanceStatus: 'Waiting' as const,
    assignedStation: 'Dyno 3',
    assignedStationCode: 'D3',
    queueOrder: 1,
    priority: 'Urgent' as const,
    receiveDate: '2026-10-23T09:06:00.000Z',
    assemblyDate: '2026-10-23T08:06:00.000Z',
    gltFinishDate: '2026-10-23T10:45:00.000Z'
  },
  {
    id: '2410007252',
    joNumber: '2410007252',
    group: 'Power Train' as const,
    componentName: 'Transmission',
    model: 'PC2000-8',
    serialNumber: 'KTR-PC2000-984',
    customer: 'PT Berau Coal',
    assembler: 'Andi',
    status: 'In Performance' as const,
    gltStatus: 'GOOD' as const,
    performanceStatus: 'Ongoing' as const,
    assignedStation: 'Bench 1 (Transmission)',
    assignedStationCode: 'TB1',
    queueOrder: 1,
    priority: 'Urgent' as const,
    receiveDate: '2026-10-23T07:06:00.000Z',
    assemblyDate: '2026-10-23T06:06:00.000Z',
    gltFinishDate: '2026-10-23T09:06:00.000Z'
  },
  {
    id: '2410007262',
    joNumber: '2410007262',
    group: 'Power Train' as const,
    componentName: 'Main Hydraulic Pump',
    model: 'HM400-3',
    serialNumber: 'HPV165-2201',
    customer: 'PT Adaro Indonesia',
    assembler: 'Andi',
    status: 'In Performance' as const,
    gltStatus: 'GOOD' as const,
    performanceStatus: 'Waiting' as const,
    assignedStation: 'Bench 3 (PPM)',
    assignedStationCode: 'TB3',
    queueOrder: 1,
    priority: 'Normal' as const,
    receiveDate: '2026-10-23T11:06:00.000Z',
    assemblyDate: '2026-10-23T10:06:00.000Z',
    gltFinishDate: '2026-10-23T13:36:00.000Z'
  },

  // --- CLOSED / DONE (7 jobs matching Screenshot 30) ---
  {
    id: '2410007253',
    joNumber: '2410007253',
    group: 'Engine' as const,
    componentName: 'Engine Assy',
    model: 'D85ESS-2',
    serialNumber: 'SAA6D125E-5-67312',
    customer: 'PT United Tractors Semen',
    assembler: 'Joko',
    status: 'Done' as const,
    gltStatus: 'GOOD' as const,
    performanceStatus: 'GOOD' as const,
    assignedStation: 'Dyno 2',
    assignedStationCode: 'D2',
    queueOrder: 0,
    priority: 'Normal' as const,
    receiveDate: '2026-10-22T17:06:00.000Z',
    assemblyDate: '2026-10-22T16:06:00.000Z',
    gltFinishDate: '2026-10-22T20:21:00.000Z',
    perfFinishDate: '2026-10-23T08:30:00.000Z',
    completedAt: '2026-10-23T09:00:00.000Z',
    notes: 'Certificate approved by Supervisor'
  },
  {
    id: '2410007250',
    joNumber: '2410007250',
    group: 'Power Train' as const,
    componentName: 'Differential',
    model: 'HD785-7',
    serialNumber: 'DF-HD785-441',
    customer: 'PT Kaltim Prima Coal',
    assembler: 'Joko',
    status: 'Done' as const,
    gltStatus: 'GOOD' as const,
    performanceStatus: 'GOOD' as const,
    assignedStation: 'Bench 1 (Transmission)',
    assignedStationCode: 'TB1',
    queueOrder: 0,
    priority: 'Normal' as const,
    receiveDate: '2026-10-21T14:06:00.000Z',
    assemblyDate: '2026-10-21T13:06:00.000Z',
    gltFinishDate: '2026-10-21T16:15:00.000Z',
    perfFinishDate: '2026-10-22T10:00:00.000Z',
    completedAt: '2026-10-22T11:00:00.000Z'
  },
  {
    id: '2410007249',
    joNumber: '2410007249',
    group: 'Power Train' as const,
    componentName: 'Final Drive',
    model: 'PC300-8',
    serialNumber: 'FD-PC300-112',
    customer: 'PT Berau Coal',
    assembler: 'Rina',
    status: 'Done' as const,
    gltStatus: 'GOOD' as const,
    performanceStatus: 'GOOD' as const,
    assignedStation: 'Bench 1 (Transmission)',
    assignedStationCode: 'TB1',
    queueOrder: 0,
    priority: 'Normal' as const,
    receiveDate: '2026-10-21T11:06:00.000Z',
    assemblyDate: '2026-10-21T10:06:00.000Z',
    gltFinishDate: '2026-10-21T13:30:00.000Z',
    perfFinishDate: '2026-10-22T08:30:00.000Z',
    completedAt: '2026-10-22T09:30:00.000Z'
  },
  {
    id: '2410007248',
    joNumber: '2410007248',
    group: 'Engine' as const,
    componentName: 'Water Pump',
    model: 'PC1250-8',
    serialNumber: 'WP-PC1250-771',
    customer: 'PT Bukit Asam',
    assembler: 'Agus',
    status: 'Done' as const,
    gltStatus: 'GOOD' as const,
    performanceStatus: 'GOOD' as const,
    assignedStation: 'Dyno 1',
    assignedStationCode: 'D1',
    queueOrder: 0,
    priority: 'Normal' as const,
    receiveDate: '2026-10-20T16:06:00.000Z',
    assemblyDate: '2026-10-20T15:06:00.000Z',
    gltFinishDate: '2026-10-20T18:00:00.000Z',
    perfFinishDate: '2026-10-21T09:00:00.000Z',
    completedAt: '2026-10-21T10:00:00.000Z'
  },
  {
    id: '2410007247',
    joNumber: '2410007247',
    group: 'Engine' as const,
    componentName: 'Cylinder Head',
    model: 'HD785-7',
    serialNumber: 'CH-HD785-231',
    customer: 'PT Pamapersada Nusantara',
    assembler: 'Budi',
    status: 'Done' as const,
    gltStatus: 'GOOD' as const,
    performanceStatus: 'GOOD' as const,
    assignedStation: 'Dyno 2',
    assignedStationCode: 'D2',
    queueOrder: 0,
    priority: 'Normal' as const,
    receiveDate: '2026-10-20T13:06:00.000Z',
    assemblyDate: '2026-10-20T12:06:00.000Z',
    gltFinishDate: '2026-10-20T15:20:00.000Z',
    perfFinishDate: '2026-10-21T08:00:00.000Z',
    completedAt: '2026-10-21T09:00:00.000Z'
  },
  {
    id: '2410007246',
    joNumber: '2410007246',
    group: 'Power Train' as const,
    componentName: 'Transmission',
    model: 'D155A-6R',
    serialNumber: 'KTR-D155-884',
    customer: 'PT Vale Indonesia',
    assembler: 'Andi',
    status: 'Done' as const,
    gltStatus: 'GOOD' as const,
    performanceStatus: 'GOOD' as const,
    assignedStation: 'Bench 1 (Transmission)',
    assignedStationCode: 'TB1',
    queueOrder: 0,
    priority: 'Normal' as const,
    receiveDate: '2026-10-19T17:06:00.000Z',
    assemblyDate: '2026-10-19T16:06:00.000Z',
    gltFinishDate: '2026-10-19T19:30:00.000Z',
    perfFinishDate: '2026-10-20T11:00:00.000Z',
    completedAt: '2026-10-20T12:00:00.000Z'
  },
  {
    id: '2410007245',
    joNumber: '2410007245',
    group: 'Engine' as const,
    componentName: 'Engine Assy',
    model: 'PC2000-8',
    serialNumber: 'SAA12V140E-3-1882',
    customer: 'PT Adaro Indonesia',
    assembler: 'Agus',
    status: 'Done' as const,
    gltStatus: 'GOOD' as const,
    performanceStatus: 'GOOD' as const,
    assignedStation: 'Dyno 3',
    assignedStationCode: 'D3',
    queueOrder: 0,
    priority: 'Normal' as const,
    receiveDate: '2026-10-19T09:06:00.000Z',
    assemblyDate: '2026-10-19T08:06:00.000Z',
    gltFinishDate: '2026-10-19T11:45:00.000Z',
    perfFinishDate: '2026-10-20T08:00:00.000Z',
    completedAt: '2026-10-20T09:00:00.000Z'
  }
];
