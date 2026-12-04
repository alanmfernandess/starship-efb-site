import { correctedTakeoffV1 } from './takeoff-v1.js';
import { correctedExtendedTOFL, correctedRetractedTOFL, takeoffTOFLLimits } from './takeoff-tofl.js';

// Source tables NC000136A–K (sea level through 10,000 ft).
const temperatures = [-30, -10, 0, 10, 20, 30, 40, 52];
const weights = [12000, 13000, 13450, 14000, 14900];

// Each weight group contains V1, VR, V2 (KIAS), and TOFL (ft), in that order.
const extendedTables = [
  { altitude: 0, groups: [
    [
      [91, 91, 91, 91, 91, 91, 91, 91],
      [91, 91, 91, 91, 91, 91, 91, 91],
      [105, 105, 105, 105, 105, 105, 105, 104],
      [2535, 2730, 2830, 2945, 3065, 3188, 3313, 3653],
    ],
    [
      [91, 91, 91, 91, 91, 91, 91, 94],
      [94, 94, 94, 94, 94, 94, 94, 95],
      [107, 107, 107, 107, 107, 107, 107, 107],
      [2620, 2823, 2927, 3049, 3175, 3304, 3436, 4029],
    ],
    [
      [93, 93, 93, 93, 93, 93, 93, 97],
      [96, 96, 96, 96, 96, 96, 96, 98],
      [109, 109, 109, 109, 109, 109, 109, 109],
      [2727, 2941, 3051, 3179, 3312, 3447, 3586, 4346],
    ],
    [
      [94, 94, 94, 94, 95, 95, 96, 100],
      [97, 98, 98, 98, 98, 98, 99, 100],
      [110, 110, 110, 110, 110, 110, 110, 110],
      [2858, 3086, 3203, 3339, 3500, 3680, 3864, 4797],
    ],
    [
      [97, 98, 99, 99, 100, 100, 100, null],
      [101, 101, 101, 101, 101, 102, 102, null],
      [113, 113, 113, 113, 113, 113, 113, null],
      [3087, 3397, 3565, 3755, 3953, 4163, 4366, null],
    ],
  ] },
  { altitude: 1000, groups: [
    [
      [91, 91, 91, 91, 91, 91, 91, 91],
      [91, 91, 91, 91, 91, 91, 91, 92],
      [105, 105, 105, 105, 105, 105, 104, 104],
      [2621, 2827, 2946, 3070, 3197, 3327, 3485, 3867],
    ],
    [
      [91, 91, 91, 91, 91, 91, 91, 96],
      [94, 94, 94, 94, 94, 94, 95, 96],
      [107, 107, 107, 107, 107, 107, 107, 107],
      [2710, 2924, 3049, 3180, 3314, 3451, 3619, 4384],
    ],
    [
      [93, 93, 93, 93, 93, 93, 94, 98],
      [96, 96, 96, 96, 96, 96, 97, 98],
      [109, 109, 109, 109, 109, 109, 109, 109],
      [2821, 3047, 3179, 3317, 3458, 3602, 3867, 4826],
    ],
    [
      [94, 94, 94, 95, 95, 96, 97, null],
      [98, 98, 98, 98, 98, 99, 99, null],
      [110, 110, 110, 110, 110, 110, 110, null],
      [2959, 3199, 3339, 3507, 3695, 3885, 4159, null],
    ],
    [
      [97, 99, 99, 100, 100, 101, 102, null],
      [101, 101, 101, 101, 102, 102, 102, null],
      [113, 113, 113, 113, 113, 113, 113, null],
      [3218, 3559, 3755, 3961, 4180, 4390, 4711, null],
    ],
  ] },
  { altitude: 2000, groups: [
    [
      [91, 91, 91, 91, 91, 91, 91, 91],
      [91, 91, 91, 91, 91, 91, 91, 92],
      [105, 105, 105, 105, 105, 105, 104, 104],
      [2713, 2943, 3072, 3203, 3338, 3475, 3676, 4101],
    ],
    [
      [91, 91, 91, 91, 91, 91, 92, 96],
      [94, 94, 94, 94, 94, 95, 95, 96],
      [107, 107, 107, 107, 107, 107, 107, 107],
      [2805, 3046, 3182, 3321, 3463, 3608, 3886, 4902],
    ],
    [
      [93, 93, 93, 93, 93, 93, 95, null],
      [96, 96, 96, 96, 96, 97, 97, null],
      [109, 109, 109, 109, 109, 109, 109, null],
      [2922, 3176, 3319, 3465, 3615, 3800, 4172, null],
    ],
    [
      [94, 94, 95, 95, 96, 96, 98, null],
      [98, 98, 98, 98, 99, 99, 99, null],
      [110, 110, 110, 110, 110, 110, 110, null],
      [3066, 3336, 3509, 3704, 3901, 4105, 4521, null],
    ],
    [
      [98, 99, 100, 100, 101, 101, 102, null],
      [101, 101, 101, 102, 102, 102, 102, null],
      [113, 113, 113, 113, 113, 113, 113, null],
      [3366, 3750, 3962, 4191, 4408, 4642, 5216, null],
    ],
  ] },
  { altitude: 3000, groups: [
    [
      [91, 91, 91, 91, 91, 91, 91, 92],
      [91, 91, 91, 91, 91, 91, 91, 92],
      [105, 105, 105, 105, 105, 104, 104, 104],
      [2810, 3069, 3206, 3345, 3488, 3634, 3886, 4436],
    ],
    [
      [91, 91, 91, 91, 91, 91, 93, null],
      [94, 94, 94, 94, 95, 95, 95, null],
      [107, 107, 107, 107, 107, 107, 107, null],
      [2906, 3179, 3323, 3470, 3621, 3776, 4215, null],
    ],
    [
      [93, 93, 93, 93, 93, 94, 96, null],
      [96, 96, 96, 97, 97, 97, 97, null],
      [109, 109, 109, 109, 109, 109, 109, null],
      [3029, 3316, 3467, 3625, 3818, 4023, 4544, null],
    ],
    [
      [94, 95, 95, 96, 96, 97, 99, null],
      [98, 98, 98, 99, 99, 99, 99, null],
      [110, 110, 110, 110, 110, 110, 110, null],
      [3179, 3505, 3707, 3911, 4124, 4337, 4923, null],
    ],
    [
      [98, 100, 100, 101, 101, 102, null, null],
      [101, 101, 102, 102, 102, 102, null, null],
      [113, 113, 113, 113, 113, 113, null, null],
      [3530, 3958, 4194, 4420, 4664, 4914, null, null],
    ],
  ] },
  { altitude: 4000, groups: [
    [
      [91, 91, 91, 91, 91, 91, 91, 93],
      [91, 91, 91, 91, 91, 91, 91, 93],
      [105, 105, 105, 105, 105, 104, 104, 104],
      [2924, 3204, 3349, 3497, 3649, 3828, 4116, 5022],
    ],
    [
      [91, 91, 91, 91, 91, 92, 95, null],
      [94, 94, 94, 95, 95, 95, 96, null],
      [107, 107, 107, 107, 107, 107, 107, null],
      [3026, 3321, 3474, 3631, 3791, 4038, 4594, null],
    ],
    [
      [93, 93, 93, 93, 94, 95, 98, null],
      [96, 96, 97, 97, 97, 97, 98, null],
      [109, 109, 109, 109, 109, 109, 109, null],
      [3154, 3465, 3629, 3831, 4043, 4334, 4957, null],
    ],
    [
      [94, 95, 96, 96, 97, 98, 100, null],
      [98, 98, 99, 99, 99, 99, 100, null],
      [110, 110, 110, 110, 110, 110, 110, null],
      [3313, 3704, 3915, 4136, 4390, 4686, 5546, null],
    ],
    [
      [99, 100, 101, 101, 102, 102, null, null],
      [101, 102, 102, 102, 102, 102, null, null],
      [113, 113, 113, 113, 113, 113, null, null],
      [3717, 4190, 4424, 4678, 4941, 5364, null, null],
    ],
  ] },
  { altitude: 5000, groups: [
    [
      [91, 91, 91, 91, 91, 91, 91, null],
      [91, 91, 91, 91, 91, 91, 92, null],
      [105, 105, 105, 105, 104, 104, 104, null],
      [3051, 3348, 3502, 3660, 3821, 4045, 4370, null],
    ],
    [
      [91, 91, 91, 91, 92, 93, 96, null],
      [94, 94, 95, 95, 95, 95, 96, null],
      [107, 107, 107, 107, 107, 107, 107, null],
      [3160, 3473, 3636, 3802, 3982, 4364, 5045, null],
    ],
    [
      [93, 93, 93, 94, 94, 96, 98, null],
      [96, 97, 97, 97, 97, 97, 98, null],
      [109, 109, 109, 109, 109, 109, 109, null],
      [3295, 3627, 3837, 4057, 4283, 4700, 5608, null],
    ],
    [
      [95, 96, 96, 97, 97, 99, null, null],
      [98, 99, 99, 99, 99, 99, null, null],
      [110, 110, 110, 110, 110, 110, null, null],
      [3477, 3914, 4143, 4376, 4627, 5090, null, null],
    ],
    [
      [100, 101, 101, 102, 102, null, null, null],
      [101, 102, 102, 102, 102, null, null, null],
      [113, 113, 113, 113, 113, null, null, null],
      [3926, 4422, 4685, 4960, 5243, null, null, null],
    ],
  ] },
  { altitude: 6000, groups: [
    [
      [91, 91, 91, 91, 91, 91, 91, null],
      [91, 91, 91, 91, 91, 91, 92, null],
      [105, 105, 105, 105, 104, 104, 104, null],
      [3186, 3502, 3665, 3833, 4008, 4280, 4651, null],
    ],
    [
      [91, 91, 91, 92, 92, 94, null, null],
      [94, 95, 95, 95, 95, 96, null, null],
      [107, 107, 107, 107, 107, 107, null, null],
      [3302, 3636, 3809, 3998, 4238, 4738, null, null],
    ],
    [
      [93, 93, 94, 94, 95, 97, null, null],
      [96, 97, 97, 97, 97, 98, null, null],
      [109, 109, 109, 109, 109, 109, null, null],
      [3445, 3836, 4064, 4299, 4558, 5121, null, null],
    ],
    [
      [95, 96, 97, 97, 98, 100, null, null],
      [98, 99, 99, 99, 99, 100, null, null],
      [110, 110, 110, 110, 110, 110, null, null],
      [3675, 4142, 4386, 4645, 4931, 5637, null, null],
    ],
    [
      [100, 101, 102, 102, 102, null, null, null],
      [102, 102, 102, 102, 102, null, null, null],
      [113, 113, 113, 113, 113, null, null, null],
      [4156, 4685, 4971, 5264, 5658, null, null, null],
    ],
  ] },
  { altitude: 7000, groups: [
    [
      [91, 91, 91, 91, 91, 91, 92, null],
      [91, 91, 91, 91, 91, 91, 92, null],
      [105, 105, 105, 104, 104, 104, 104, null],
      [3331, 3667, 3841, 4014, 4241, 4538, 5148, null],
    ],
    [
      [91, 91, 92, 92, 93, 96, null, null],
      [94, 95, 95, 95, 95, 96, null, null],
      [107, 107, 107, 107, 107, 107, null, null],
      [3455, 3810, 4008, 4237, 4604, 5162, null, null],
    ],
    [
      [93, 94, 94, 95, 96, 98, null, null],
      [96, 97, 97, 97, 97, 98, null, null],
      [109, 109, 109, 109, 109, 109, null, null],
      [3606, 4065, 4309, 4552, 4956, 5667, null, null],
    ],
    [
      [96, 97, 97, 98, 99, null, null, null],
      [99, 99, 99, 99, 100, null, null, null],
      [110, 110, 110, 110, 110, null, null, null],
      [3887, 4386, 4656, 4926, 5365, null, null, null],
    ],
    [
      [101, 102, 102, 102, null, null, null, null],
      [102, 102, 102, 102, null, null, null, null],
      [113, 113, 113, 113, null, null, null, null],
      [4392, 4971, 5276, 5636, null, null, null, null],
    ],
  ] },
  { altitude: 8000, groups: [
    [
      [91, 91, 91, 91, 91, 91, null, null],
      [91, 91, 91, 91, 91, 92, null, null],
      [105, 105, 104, 104, 104, 104, null, null],
      [3486, 3843, 4023, 4208, 4493, 4827, null, null],
    ],
    [
      [91, 92, 92, 93, 95, 96, null, null],
      [95, 95, 95, 95, 96, 96, null, null],
      [107, 107, 107, 107, 107, 107, null, null],
      [3619, 4010, 4248, 4494, 5003, 5792, null, null],
    ],
    [
      [93, 94, 95, 96, 98, null, null, null],
      [97, 97, 97, 97, 98, null, null, null],
      [109, 109, 109, 109, 109, null, null, null],
      [3811, 4312, 4564, 4836, 5393, null, null, null],
    ],
    [
      [96, 97, 98, 99, 100, null, null, null],
      [99, 99, 99, 99, 100, null, null, null],
      [110, 110, 110, 110, 110, null, null, null],
      [4116, 4658, 4939, 5229, 5982, null, null, null],
    ],
    [
      [101, 102, 102, 102, null, null, null, null],
      [102, 102, 102, 102, null, null, null, null],
      [113, 113, 113, 113, null, null, null, null],
      [4655, 5278, 5652, 6059, null, null, null, null],
    ],
  ] },
  { altitude: 9000, groups: [
    [
      [91, 91, 91, 91, 91, 92, null, null],
      [91, 91, 91, 91, 91, 92, null, null],
      [105, 104, 104, 104, 104, 104, null, null],
      [3652, 4027, 4218, 4449, 4767, 5196, null, null],
    ],
    [
      [91, 92, 93, 94, 96, null, null, null],
      [95, 95, 95, 96, 96, null, null, null],
      [107, 107, 107, 107, 107, null, null, null],
      [3794, 4251, 4508, 4860, 5445, null, null, null],
    ],
    [
      [94, 95, 96, 97, 98, null, null, null],
      [97, 97, 97, 98, 98, null, null, null],
      [109, 109, 109, 109, 109, null, null, null],
      [4043, 4568, 4850, 5233, 5998, null, null, null],
    ],
    [
      [97, 98, 98, 100, null, null, null, null],
      [99, 99, 99, 100, null, null, null, null],
      [110, 110, 110, 110, null, null, null, null],
      [4359, 4943, 5235, 5662, null, null, null, null],
    ],
    [
      [102, 102, 102, null, null, null, null, null],
      [102, 102, 102, null, null, null, null, null],
      [113, 113, 113, null, null, null, null, null],
      [4939, 5657, 6080, null, null, null, null, null],
    ],
  ] },
  { altitude: 10000, groups: [
    [
      [91, 91, 91, 91, 91, 92, null, null],
      [91, 91, 91, 91, 92, 92, null, null],
      [105, 104, 104, 104, 104, 104, null, null],
      [3830, 4224, 4429, 4720, 5068, 5895, null, null],
    ],
    [
      [92, 93, 93, 95, 96, null, null, null],
      [95, 95, 95, 96, 96, null, null, null],
      [107, 107, 107, 107, 107, null, null, null],
      [3990, 4513, 4790, 5282, 6078, null, null, null],
    ],
    [
      [94, 96, 96, 98, null, null, null, null],
      [97, 97, 97, 98, null, null, null, null],
      [109, 109, 109, 109, null, null, null, null],
      [4291, 4856, 5154, 5702, null, null, null, null],
    ],
    [
      [97, 98, 99, null, null, null, null, null],
      [99, 99, 99, null, null, null, null, null],
      [110, 110, 110, null, null, null, null, null],
      [4636, 5242, 5574, null, null, null, null, null],
    ],
    [
      [102, 102, null, null, null, null, null, null],
      [102, 102, null, null, null, null, null, null],
      [113, 113, null, null, null, null, null, null],
      [5252, 6088, null, null, null, null, null, null],
    ],
  ] },
];

// Source tables NC000135A–K (sea level through 10,000 ft).
const retractedTables = [
  { altitude: 0, groups: [
    [
      [96, 97, 97, 97, 98, 98, 98, 101],
      [106, 106, 106, 106, 106, 106, 106, 106],
      [118, 117, 117, 117, 117, 117, 116, 114],
      [2589, 2828, 2952, 3093, 3239, 3391, 3496, 4180],
    ],
    [
      [97, 98, 98, 99, 99, 99, 99, 103],
      [106, 106, 106, 106, 106, 106, 106, 106],
      [117, 117, 116, 116, 116, 116, 115, 114],
      [2739, 2993, 3125, 3276, 3433, 3595, 3709, 4554],
    ],
    [
      [98, 98, 99, 99, 99, 100, 100, 104],
      [106, 106, 106, 106, 106, 106, 106, 106],
      [117, 116, 116, 116, 116, 115, 115, 114],
      [2808, 3070, 3206, 3362, 3524, 3692, 3831, 4702],
    ],
    [
      [98, 99, 99, 100, 100, 100, 100, 104],
      [106, 106, 106, 106, 106, 106, 106, 106],
      [116, 116, 116, 115, 115, 115, 115, 114],
      [2894, 3166, 3308, 3470, 3639, 3815, 3992, 4873],
    ],
    [
      [101, 102, 103, 103, 104, 105, 105, null],
      [107, 108, 108, 108, 108, 108, 108, null],
      [117, 117, 117, 117, 117, 117, 117, null],
      [3128, 3468, 3648, 3853, 4069, 4298, 4539, null],
    ],
  ] },
  { altitude: 1000, groups: [
    [
      [97, 97, 97, 98, 98, 98, 98, 103],
      [106, 106, 106, 106, 106, 106, 106, 106],
      [118, 117, 117, 117, 116, 116, 115, 114],
      [2694, 2947, 3093, 3245, 3403, 3565, 3732, 4585],
    ],
    [
      [98, 98, 99, 99, 99, 99, 100, 104],
      [106, 106, 106, 106, 106, 106, 106, 106],
      [117, 116, 116, 116, 116, 115, 115, 114],
      [2850, 3120, 3276, 3439, 3608, 3782, 4001, 4927],
    ],
    [
      [98, 99, 99, 99, 100, 100, 101, 104],
      [106, 106, 106, 106, 106, 106, 106, 106],
      [117, 116, 116, 116, 115, 115, 115, 114],
      [2923, 3201, 3362, 3530, 3704, 3886, 4142, 5075],
    ],
    [
      [99, 99, 100, 100, 100, 101, 102, null],
      [106, 106, 106, 106, 106, 106, 106, null],
      [116, 116, 115, 115, 115, 115, 114, null],
      [3013, 3303, 3470, 3645, 3829, 4033, 4328, null],
    ],
    [
      [102, 103, 103, 104, 105, 106, 107, null],
      [108, 108, 108, 108, 108, 108, 109, null],
      [117, 117, 117, 117, 117, 117, 117, null],
      [3276, 3641, 3853, 4077, 4315, 4566, 4905, null],
    ],
  ] },
  { altitude: 2000, groups: [
    [
      [97, 97, 98, 98, 98, 98, 99, 104],
      [106, 106, 106, 106, 106, 106, 106, 106],
      [118, 117, 117, 116, 116, 116, 115, 114],
      [2806, 3088, 3246, 3410, 3578, 3727, 4018, 4992],
    ],
    [
      [98, 99, 99, 99, 99, 99, 101, 105],
      [106, 106, 106, 106, 106, 106, 106, 106],
      [117, 116, 116, 116, 115, 115, 114, 114],
      [2970, 3271, 3440, 3615, 3797, 3958, 4348, 5336],
    ],
    [
      [98, 99, 99, 100, 100, 100, 102, null],
      [106, 106, 106, 106, 106, 106, 106, null],
      [116, 116, 116, 115, 115, 115, 114, null],
      [3046, 3357, 3531, 3712, 3900, 4085, 4514, null],
    ],
    [
      [99, 100, 100, 100, 101, 101, 103, null],
      [106, 106, 106, 106, 106, 106, 106, null],
      [116, 115, 115, 115, 115, 115, 114, null],
      [3141, 3465, 3647, 3838, 4050, 4262, 4722, null],
    ],
    [
      [102, 103, 104, 105, 106, 106, 107, null],
      [108, 108, 108, 108, 108, 108, 109, null],
      [117, 117, 117, 117, 117, 117, 117, null],
      [3436, 3846, 4079, 4326, 4586, 4821, 5304, null],
    ],
  ] },
  { altitude: 3000, groups: [
    [
      [97, 98, 98, 98, 99, 99, 100, 104],
      [106, 106, 106, 106, 106, 106, 106, 106],
      [117, 117, 116, 116, 116, 115, 114, 114],
      [2925, 3242, 3412, 3587, 3765, 3901, 4370, 5424],
    ],
    [
      [98, 99, 99, 99, 100, 100, 102, null],
      [106, 106, 106, 106, 106, 106, 106, null],
      [116, 116, 116, 115, 115, 115, 114, null],
      [3097, 3436, 3618, 3806, 3998, 4171, 4755, null],
    ],
    [
      [99, 99, 100, 100, 100, 101, 103, null],
      [106, 106, 106, 106, 106, 106, 106, null],
      [116, 116, 115, 115, 115, 115, 114, null],
      [3177, 3527, 3715, 3910, 4111, 4318, 4924, null],
    ],
    [
      [99, 100, 100, 101, 101, 102, 104, null],
      [106, 106, 106, 106, 106, 106, 106, null],
      [116, 115, 115, 115, 115, 115, 114, null],
      [3278, 3642, 3841, 4061, 4290, 4511, 5101, null],
    ],
    [
      [103, 104, 105, 106, 106, 106, null, null],
      [108, 108, 108, 108, 109, 109, null, null],
      [117, 117, 117, 117, 117, 117, null, null],
      [3609, 4073, 4329, 4599, 4843, 5101, null, null],
    ],
  ] },
  { altitude: 4000, groups: [
    [
      [97, 98, 98, 99, 99, 99, 102, null],
      [106, 106, 106, 106, 106, 106, 106, null],
      [117, 116, 116, 116, 116, 115, 114, null],
      [3064, 3409, 3590, 3775, 3966, 4167, 4778, null],
    ],
    [
      [98, 99, 99, 100, 100, 101, 103, null],
      [106, 106, 106, 106, 106, 106, 106, null],
      [116, 116, 115, 115, 115, 115, 114, null],
      [3245, 3615, 3810, 4010, 4216, 4505, 5167, null],
    ],
    [
      [99, 100, 100, 100, 101, 102, 104, null],
      [106, 106, 106, 106, 106, 106, 106, null],
      [116, 115, 115, 115, 115, 114, 114, null],
      [3330, 3712, 3914, 4124, 4357, 4674, 5329, null],
    ],
    [
      [100, 100, 101, 101, 102, 103, 105, null],
      [106, 106, 106, 106, 106, 106, 106, null],
      [115, 115, 115, 115, 115, 114, 114, null],
      [3437, 3837, 4066, 4303, 4553, 4902, 5521, null],
    ],
    [
      [103, 105, 106, 106, 106, 107, null, null],
      [108, 108, 108, 109, 109, 109, null, null],
      [117, 117, 117, 117, 117, 117, null, null],
      [3811, 4324, 4605, 4857, 5129, 5496, null, null],
    ],
  ] },
  { altitude: 5000, groups: [
    [
      [98, 98, 99, 99, 99, 100, 103, null],
      [106, 106, 106, 106, 106, 106, 106, null],
      [117, 116, 116, 116, 115, 115, 114, null],
      [3218, 3588, 3781, 3979, 4160, 4518, 5245, null],
    ],
    [
      [99, 99, 100, 100, 100, 102, 104, null],
      [106, 106, 106, 106, 106, 106, 106, null],
      [116, 115, 115, 115, 115, 114, 114, null],
      [3411, 3808, 4015, 4229, 4453, 4908, 5610, null],
    ],
    [
      [99, 100, 100, 101, 101, 103, 105, null],
      [106, 106, 106, 106, 106, 106, 106, null],
      [116, 115, 115, 115, 115, 114, 114, null],
      [3501, 3912, 4130, 4372, 4615, 5111, 5778, null],
    ],
    [
      [100, 101, 101, 102, 102, 104, null, null],
      [106, 106, 106, 106, 106, 106, null, null],
      [115, 115, 115, 115, 115, 114, null, null],
      [3615, 4063, 4309, 4569, 4831, 5281, null, null],
    ],
    [
      [104, 106, 106, 107, 107, 108, null, null],
      [108, 108, 109, 109, 109, 109, null, null],
      [117, 117, 117, 117, 117, 117, null, null],
      [4037, 4601, 4864, 5149, 5422, 5953, null, null],
    ],
  ] },
  { altitude: 6000, groups: [
    [
      [98, 99, 99, 99, 99, 101, 104, null],
      [106, 106, 106, 106, 106, 106, 106, null],
      [117, 116, 116, 115, 115, 114, 114, null],
      [3385, 3780, 3985, 4198, 4383, 4917, 5704, null],
    ],
    [
      [99, 100, 100, 101, 101, 103, null, null],
      [106, 106, 106, 106, 106, 106, null, null],
      [116, 115, 115, 115, 115, 114, null, null],
      [3589, 4014, 4237, 4478, 4742, 5341, null, null],
    ],
    [
      [100, 100, 101, 101, 102, 104, null, null],
      [106, 106, 106, 106, 106, 106, null, null],
      [115, 115, 115, 115, 114, 114, null, null],
      [3686, 4129, 4380, 4641, 4921, 5501, null, null],
    ],
    [
      [100, 101, 102, 103, 103, 104, null, null],
      [106, 106, 106, 106, 106, 106, null, null],
      [115, 115, 115, 115, 114, 114, null, null],
      [3808, 4308, 4577, 4859, 5146, 5700, null, null],
    ],
    [
      [105, 106, 107, 107, 107, null, null, null],
      [108, 109, 109, 109, 109, null, null, null],
      [117, 117, 117, 117, 117, null, null, null],
      [4288, 4862, 5159, 5441, 5769, null, null, null],
    ],
  ] },
  { altitude: 7000, groups: [
    [
      [98, 99, 99, 100, 100, 103, 105, null],
      [106, 106, 106, 106, 106, 106, 106, null],
      [116, 116, 115, 115, 115, 114, 114, null],
      [3566, 3986, 4207, 4422, 4762, 5389, 6223, null],
    ],
    [
      [99, 100, 101, 101, 102, 104, null, null],
      [106, 106, 106, 106, 106, 106, null, null],
      [115, 115, 115, 115, 114, 114, null, null],
      [3784, 4237, 4488, 4748, 5178, 5778, null, null],
    ],
    [
      [100, 101, 101, 102, 103, 104, null, null],
      [106, 106, 106, 106, 106, 106, null, null],
      [115, 115, 115, 115, 114, 114, null, null],
      [3887, 4380, 4652, 4926, 5364, 5951, null, null],
    ],
    [
      [101, 102, 103, 103, 104, null, null, null],
      [106, 106, 106, 106, 106, null, null, null],
      [115, 115, 115, 114, 114, null, null, null],
      [4034, 4578, 4870, 5151, 5558, null, null, null],
    ],
    [
      [105, 107, 107, 107, null, null, null, null],
      [108, 109, 109, 109, null, null, null, null],
      [117, 117, 117, 117, null, null, null, null],
      [4565, 5159, 5453, 5770, null, null, null, null],
    ],
  ] },
  { altitude: 8000, groups: [
    [
      [99, 99, 100, 100, 102, 104, null, null],
      [106, 106, 106, 106, 106, 106, null, null],
      [116, 115, 115, 115, 114, 114, null, null],
      [3758, 4209, 4440, 4642, 5193, 5864, null, null],
    ],
    [
      [100, 101, 101, 101, 103, 105, null, null],
      [106, 106, 106, 106, 106, 106, null, null],
      [115, 115, 115, 114, 114, 114, null, null],
      [3991, 4490, 4762, 5029, 5628, 6290, null, null],
    ],
    [
      [100, 101, 102, 102, 104, null, null, null],
      [106, 106, 106, 106, 106, null, null, null],
      [115, 115, 115, 114, 114, null, null, null],
      [4102, 4654, 4942, 5225, 5797, null, null, null],
    ],
    [
      [101, 103, 103, 103, 104, null, null, null],
      [106, 106, 106, 106, 106, null, null, null],
      [115, 115, 115, 114, 114, null, null, null],
      [4280, 4872, 5166, 5438, 6006, null, null, null],
    ],
    [
      [106, 107, 107, 108, null, null, null, null],
      [108, 109, 109, 109, null, null, null, null],
      [117, 117, 117, 117, null, null, null, null],
      [4832, 5455, 5785, 6100, null, null, null, null],
    ],
  ] },
  { altitude: 9000, groups: [
    [
      [99, 100, 100, 101, 103, 104, null, null],
      [106, 106, 106, 106, 106, 106, null, null],
      [116, 115, 115, 115, 114, 114, null, null],
      [3965, 4443, 4691, 5024, 5689, 6380, null, null],
    ],
    [
      [100, 101, 102, 103, 104, null, null, null],
      [106, 106, 106, 106, 106, null, null, null],
      [115, 115, 115, 114, 114, null, null, null],
      [4215, 4766, 5058, 5471, 6088, null, null, null],
    ],
    [
      [101, 102, 103, 103, 104, null, null, null],
      [106, 106, 106, 106, 106, null, null, null],
      [115, 115, 115, 114, 114, null, null, null],
      [4355, 4945, 5256, 5649, 6267, null, null, null],
    ],
    [
      [102, 103, 103, 104, null, null, null, null],
      [106, 106, 106, 106, null, null, null, null],
      [115, 115, 114, 114, null, null, null, null],
      [4550, 5170, 5465, 5853, null, null, null, null],
    ],
    [
      [106, 107, 108, null, null, null, null, null],
      [109, 109, 109, null, null, null, null, null],
      [117, 117, 117, null, null, null, null, null],
      [5124, 5790, 6117, null, null, null, null, null],
    ],
  ] },
  { altitude: 10000, groups: [
    [
      [99, 100, 100, 102, 104, null, null, null],
      [106, 106, 106, 106, 106, null, null, null],
      [115, 115, 115, 114, 114, null, null, null],
      [4189, 4696, 4949, 5492, 6158, null, null, null],
    ],
    [
      [100, 102, 102, 104, 105, null, null, null],
      [106, 106, 106, 106, 106, null, null, null],
      [115, 115, 114, 114, 114, null, null, null],
      [4467, 5064, 5374, 5948, 6589, null, null, null],
    ],
    [
      [101, 103, 103, 104, null, null, null, null],
      [106, 106, 106, 106, null, null, null, null],
      [115, 115, 114, 114, null, null, null, null],
      [4629, 5262, 5578, 6111, null, null, null, null],
    ],
    [
      [103, 103, 104, 105, null, null, null, null],
      [106, 106, 106, 106, null, null, null, null],
      [115, 114, 114, 114, null, null, null, null],
      [4846, 5471, 5780, 6338, null, null, null, null],
    ],
    [
      [107, 108, 108, null, null, null, null, null],
      [109, 109, 109, null, null, null, null, null],
      [117, 117, 117, null, null, null, null, null],
      [5428, 6124, 6504, null, null, null, null, null],
    ],
  ] },
];

const fieldCharts = new Map([
  ['extended', { tables: extendedTables, altitudes: extendedTables.map(({ altitude }) => altitude), v35Increment: 5 }],
  ['retracted', { tables: retractedTables, altitudes: retractedTables.map(({ altitude }) => altitude), v35Increment: 11 }],
]);

function fieldChart(flaps) {
  const chart = fieldCharts.get(flaps);
  if (!chart) throw new TypeError('Unknown flap setting.');
  return chart;
}

const minimumOat = temperatures[0];
const maximumOat = temperatures.at(-1);
const minimumWeightRow = weights[0];
const maximumWeight = weights.at(-1);

function bracket(axis, value) {
  const upper = axis.findIndex((point) => point >= value);
  if (axis[upper] === value) return [[upper, 1]];
  const lower = upper - 1;
  const fraction = (value - axis[lower]) / (axis[upper] - axis[lower]);
  return [[lower, 1 - fraction], [upper, fraction]];
}

function maximumAvailableOat(altitude, weight, { tables, altitudes }) {
  let maximum = maximumOat;
  for (const [table] of bracket(altitudes, altitude)) {
    for (const [group] of bracket(weights, Math.max(minimumWeightRow, weight))) {
      const rows = tables[table].groups[group];
      const last = temperatures.findLastIndex((_, column) => rows.every((row) => row[column] !== null));
      maximum = Math.min(maximum, temperatures[last]);
    }
  }
  return maximum;
}

export function takeoffFieldPerformance(oat, pressureAltitudeFt, takeoffWeightLb, flaps = 'extended') {
  const { tables, altitudes, v35Increment } = fieldChart(flaps);
  if (!Number.isFinite(oat) || oat > maximumOat) throw new RangeError('OAT is outside the tables.');
  if (!Number.isFinite(pressureAltitudeFt) || pressureAltitudeFt > altitudes.at(-1)) {
    throw new RangeError('Pressure altitude is outside the tables.');
  }
  if (!Number.isFinite(takeoffWeightLb) || takeoffWeightLb <= 0 || takeoffWeightLb > maximumWeight) {
    throw new RangeError('Takeoff weight is outside the tables.');
  }

  const temperature = Math.max(minimumOat, oat);
  const altitude = Math.max(0, pressureAltitudeFt);
  const tableWeight = Math.max(minimumWeightRow, takeoffWeightLb);
  const temperaturePoints = bracket(temperatures, temperature);
  const altitudePoints = bracket(altitudes, altitude);
  const weightPoints = bracket(weights, tableWeight);
  const totals = [0, 0, 0, 0];

  for (const [table, altitudeFraction] of altitudePoints) {
    for (const [group, weightFraction] of weightPoints) {
      for (const [column, temperatureFraction] of temperaturePoints) {
        const cells = tables[table].groups[group].map((row) => row[column]);
        if (cells.some((value) => value === null)) return null;
        const fraction = altitudeFraction * weightFraction * temperatureFraction;
        cells.forEach((value, index) => {
          totals[index] += value * fraction;
        });
      }
    }
  }

  const [v1, vr, v2, fieldLength] = totals;
  return {
    v1, vr, v2, v35: v2 + v35Increment, fieldLength, temperature, altitude, tableWeight,
    interpolated: [temperaturePoints, altitudePoints, weightPoints].some((points) => points.length > 1),
  };
}

export function mountTakeoffField(document, units, limits) {
  const form = document.querySelector('#takeoff-field');
  const weightInput = document.querySelector('#field-weight');
  const altitudeInput = document.querySelector('#field-altitude');
  const oatInput = document.querySelector('#field-oat');
  const gradientInput = document.querySelector('#field-gradient');
  const windInput = document.querySelector('#field-wind');
  const antiSkidInput = document.querySelector('#field-anti-skid');
  const sources = document.querySelectorAll('[data-field-source]');
  const weightHelp = document.querySelector('#field-weight-help');
  const altitudeHelp = document.querySelector('#field-altitude-help');
  const oatHelp = document.querySelector('#field-oat-help');
  const gradientHelp = document.querySelector('#field-gradient-help');
  const windHelp = document.querySelector('#field-wind-help');
  const v1Label = document.querySelector('#field-v1-label');
  const outputFields = ['v1', 'vr', 'v2', 'v35', 'length'].map((id) => document.querySelector(`#field-${id}`));
  const status = document.querySelector('#field-status');

  function readRunway() {
    const runwayGradient = limits.read(gradientInput, gradientHelp, { ...takeoffTOFLLimits.gradient, suffix: '%' });
    const windComponent = limits.read(windInput, windHelp, { ...takeoffTOFLLimits.wind, suffix: ' kt' });
    const antiSkid = antiSkidInput.value;
    const antiIce = form.elements.antiIce.value;
    const valid = Number.isFinite(runwayGradient) && Number.isFinite(windComponent);
    const v1Baseline = valid && runwayGradient === 0 && windComponent === 0 && antiSkid === 'on';
    return { runwayGradient, windComponent, antiSkid, antiIce, valid,
      v1Baseline, baseline: v1Baseline && antiIce === 'off' };
  }

  function update() {
    const flaps = form.elements.flaps.value;
    const chart = fieldChart(flaps);
    for (const source of sources) source.hidden = source.dataset.fieldSource !== flaps;
    const weight = limits.read(weightInput, weightHelp, {
      min: 0, max: maximumWeight, dimension: 'weight', exclusiveMin: true,
    });
    const altitude = limits.read(altitudeInput, altitudeHelp, { min: 0, max: chart.altitudes.at(-1), dimension: 'length' });
    const hasWeightAndAltitude = Number.isFinite(weight) && Number.isFinite(altitude);
    const oatMax = hasWeightAndAltitude ? maximumAvailableOat(altitude, weight, chart) : maximumOat;
    const oat = limits.read(oatInput, oatHelp, { min: minimumOat, max: oatMax, dimension: 'temperature' });

    const runway = readRunway();
    const { baseline } = runway;
    v1Label.textContent = runway.v1Baseline ? 'V₁' : 'V₁ corr.';

    const enteredOat = units.read(oatInput, 'temperature');
    status.textContent = hasWeightAndAltitude && enteredOat > oatMax && enteredOat <= maximumOat
      ? 'No table data for these inputs.' : '';
    let values = [];
    if (hasWeightAndAltitude && Number.isFinite(oat)) {
      const result = takeoffFieldPerformance(oat, altitude, weight, flaps);
      if (result) {
        const prefix = result.interpolated ? '≈' : '';
        const speeds = [result.v1, result.vr, result.v2, result.v35];
        values = speeds.map((speed) => `${prefix}${Math.round(speed + 1e-9)}`);
        if (baseline) {
          const lengthPrefix = result.interpolated || units.label('length') === 'm' ? '≈' : '';
          const length = Math.ceil(result.fieldLength - 1e-9);
          values.push(`${lengthPrefix}${units.result(length, 'length', Math.ceil)}`);
        } else {
          const v1 = runway.valid ? correctedTakeoffV1(result.v1, result.vr, runway, flaps) : null;
          if (!runway.v1Baseline) {
            values[0] = v1 === null ? '—' : `≈${v1.toFixed(1)}`;
            if (v1 !== null) values[1] = `${prefix}${result.vr.toFixed(1)}`;
          }
          const correctLength = flaps === 'extended' ? correctedExtendedTOFL : correctedRetractedTOFL;
          const length = runway.valid ? correctLength(result.fieldLength, runway) : null;
          if (length !== null) {
            const displayed = units.label('length') === 'ft' ? Math.ceil(length - 1e-9) : length;
            values.push(`≈${units.result(displayed, 'length', Math.ceil)}`);
          }
          const unavailable = [];
          if (v1 === null) unavailable.push('V₁ outside digitized guides.');
          if (length === null) unavailable.push('Field length outside digitized guides.');
          status.textContent = runway.valid ? unavailable.join(' ') : 'Check runway inputs.';
        }
      } else {
        status.textContent = 'No table data for these inputs.';
      }
    }
    outputFields.forEach((field, index) => { field.value = values[index] ?? '—'; });
  }

  form.addEventListener('input', update);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    update();
  });
  update();
}
