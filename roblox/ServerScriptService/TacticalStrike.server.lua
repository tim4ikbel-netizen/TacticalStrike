--!strict
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local WeaponConfig = require(Shared:WaitForChild("WeaponConfig"))

local remotes = ReplicatedStorage:FindFirstChild("TacticalStrikeRemotes") or Instance.new("Folder")
remotes.Name = "TacticalStrikeRemotes"
remotes.Parent = ReplicatedStorage

local weaponAction = remotes:FindFirstChild("WeaponAction") or Instance.new("RemoteEvent")
weaponAction.Name = "WeaponAction"
weaponAction.Parent = remotes

local weaponFeedback = remotes:FindFirstChild("WeaponFeedback") or Instance.new("RemoteEvent")
weaponFeedback.Name = "WeaponFeedback"
weaponFeedback.Parent = remotes

type PlayerState = {
	weapon: string,
	ammo: number,
	reserve: number,
	credits: number,
	armor: number,
	lastShot: number,
	reloading: boolean,
	reloadToken: number,
}

local states: {[Player]: PlayerState} = {}

local function publish(player: Player)
	local state = states[player]
	if not state then return end
	player:SetAttribute("TS_Weapon", state.weapon)
	player:SetAttribute("TS_Ammo", state.ammo)
	player:SetAttribute("TS_Reserve", state.reserve)
	player:SetAttribute("TS_Credits", state.credits)
	player:SetAttribute("TS_Armor", state.armor)
	player:SetAttribute("TS_Reloading", state.reloading)
end

local function feedback(player: Player, message: string)
	weaponFeedback:FireClient(player, message)
end

local function setupPlayer(player: Player)
	states[player] = {
		weapon = "rifle",
		ammo = WeaponConfig.Weapons.rifle.Magazine,
		reserve = WeaponConfig.Weapons.rifle.Reserve,
		credits = WeaponConfig.StartingCredits,
		armor = 0,
		lastShot = 0,
		reloading = false,
		reloadToken = 0,
	}
	publish(player)
	player.CharacterAdded:Connect(function(character)
		local humanoid = character:WaitForChild("Humanoid", 10)
		if humanoid then
			humanoid.MaxHealth = 100
			humanoid.Health = 100
		end
	end)
end

local function reload(player: Player, state: PlayerState)
	local weapon = WeaponConfig.Weapons[state.weapon]
	if state.reloading or state.ammo >= weapon.Magazine or state.reserve <= 0 then return end
	state.reloading = true
	state.reloadToken += 1
	local token = state.reloadToken
	publish(player)
	task.delay(weapon.ReloadTime, function()
		if states[player] ~= state or state.reloadToken ~= token then return end
		local loaded = math.min(weapon.Magazine - state.ammo, state.reserve)
		state.ammo += loaded
		state.reserve -= loaded
		state.reloading = false
		publish(player)
	end)
end

local function buy(player: Player, state: PlayerState, item: string)
	if item == "armor" then
		if state.credits < WeaponConfig.ArmorPrice then
			feedback(player, "NOT ENOUGH CREDITS")
			return
		end
		state.credits -= WeaponConfig.ArmorPrice
		state.armor = WeaponConfig.ArmorValue
		publish(player)
		feedback(player, "ARMOR PURCHASED")
		return
	end

	local weapon = WeaponConfig.Weapons[item]
	if not weapon then return end
	if state.credits < weapon.Price then
		feedback(player, "NOT ENOUGH CREDITS")
		return
	end
	state.credits -= weapon.Price
	state.weapon = item
	state.ammo = weapon.Magazine
	state.reserve = weapon.Reserve
	state.reloading = false
	state.reloadToken += 1
	publish(player)
	feedback(player, string.upper(item) .. " PURCHASED")
end

local function fire(player: Player, state: PlayerState, origin: Vector3, direction: Vector3)
	local weapon = WeaponConfig.Weapons[state.weapon]
	local now = os.clock()
	if state.reloading or state.ammo <= 0 or now - state.lastShot < weapon.FireInterval then return end
	if direction.Magnitude < 0.9 or direction.Magnitude > 1.1 then return end

	local character = player.Character
	local head = character and character:FindFirstChild("Head")
	if not head or not head:IsA("BasePart") then return end
	if (origin - head.Position).Magnitude > 8 then return end

	state.lastShot = now
	state.ammo -= 1
	publish(player)

	local params = RaycastParams.new()
	params.FilterType = Enum.RaycastFilterType.Exclude
	params.FilterDescendantsInstances = { character }
	params.IgnoreWater = true
	local result = workspace:Raycast(origin, direction.Unit * WeaponConfig.Range, params)
	local hitName = ""
	if result then
		local model = result.Instance:FindFirstAncestorOfClass("Model")
		local humanoid = model and model:FindFirstChildOfClass("Humanoid")
		local targetPlayer = model and Players:GetPlayerFromCharacter(model)
		if humanoid and humanoid.Health > 0 and targetPlayer ~= player then
			local damage = weapon.Damage
			if result.Instance.Name == "Head" then
				damage *= WeaponConfig.HeadshotMultiplier
			end
			local targetState = targetPlayer and states[targetPlayer]
			if targetState and targetState.armor > 0 then
				local absorbed = math.min(targetState.armor, damage * 0.55)
				targetState.armor -= absorbed
				damage -= absorbed
				publish(targetPlayer)
			end
			humanoid:TakeDamage(damage)
			hitName = model.Name
		end
	end

	weaponFeedback:FireClient(player, "SHOT", origin, direction.Unit, hitName)
end

weaponAction.OnServerEvent:Connect(function(player: Player, action: string, a: any, b: any)
	local state = states[player]
	if not state then return end

	if action == "Fire" then
		if typeof(a) == "Vector3" and typeof(b) == "Vector3" then
			fire(player, state, a, b)
		end
	elseif action == "Reload" then
		reload(player, state)
	elseif action == "Buy" and typeof(a) == "string" then
		buy(player, state, a)
	end
end)

Players.PlayerAdded:Connect(setupPlayer)
Players.PlayerRemoving:Connect(function(player)
	states[player] = nil
end)
for _, player in Players:GetPlayers() do
	setupPlayer(player)
end
