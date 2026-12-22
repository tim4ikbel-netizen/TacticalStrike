--!strict
local WeaponConfig = {}

WeaponConfig.Weapons = {
	pistol = { DisplayName = "Pistol", Price = 300, Damage = 20, FireInterval = 0.30, Magazine = 20, Reserve = 60, Spread = 1.25, ReloadTime = 1.05 },
	smg = { DisplayName = "SMG", Price = 1200, Damage = 22, FireInterval = 0.085, Magazine = 30, Reserve = 90, Spread = 1.65, ReloadTime = 1.25 },
	rifle = { DisplayName = "Rifle", Price = 2700, Damage = 34, FireInterval = 0.14, Magazine = 30, Reserve = 90, Spread = 1.0, ReloadTime = 1.35 },
	sniper = { DisplayName = "Sniper", Price = 4750, Damage = 85, FireInterval = 1.2, Magazine = 10, Reserve = 30, Spread = 0.18, ReloadTime = 1.8 },
	shotgun = { DisplayName = "Shotgun", Price = 2000, Damage = 14, FireInterval = 0.75, Magazine = 8, Reserve = 32, Spread = 2.2, ReloadTime = 1.5 },
}

WeaponConfig.ArmorPrice = 650
WeaponConfig.ArmorValue = 100
WeaponConfig.StartingCredits = 800
WeaponConfig.Range = 500
WeaponConfig.HeadshotMultiplier = 1.5

return WeaponConfig
