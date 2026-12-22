--!strict
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local UserInputService = game:GetService("UserInputService")
local RunService = game:GetService("RunService")

local player = Players.LocalPlayer
local camera = workspace.CurrentCamera
local remotes = ReplicatedStorage:WaitForChild("TacticalStrikeRemotes")
local weaponAction = remotes:WaitForChild("WeaponAction") :: RemoteEvent
local weaponFeedback = remotes:WaitForChild("WeaponFeedback") :: RemoteEvent
local WeaponConfig = require(ReplicatedStorage:WaitForChild("Shared"):WaitForChild("WeaponConfig"))

player.CameraMode = Enum.CameraMode.LockFirstPerson

local firing = false
local crouching = false
local buyOpen = false
local recoil = 0
local nextShot = 0
local baseWalkSpeed = 16

local gui = Instance.new("ScreenGui")
gui.Name = "TacticalStrikeHUD"
gui.ResetOnSpawn = false
gui.Parent = player:WaitForChild("PlayerGui")

local crosshair = Instance.new("TextLabel")
crosshair.Name = "Crosshair"
crosshair.BackgroundTransparency = 1
crosshair.Size = UDim2.fromOffset(40, 40)
crosshair.Position = UDim2.fromScale(0.5, 0.5)
crosshair.AnchorPoint = Vector2.new(0.5, 0.5)
crosshair.Font = Enum.Font.Code
crosshair.Text = "+"
crosshair.TextSize = 30
crosshair.TextColor3 = Color3.fromRGB(235, 245, 220)
crosshair.Parent = gui

local status = Instance.new("TextLabel")
status.Name = "Status"
status.BackgroundColor3 = Color3.fromRGB(12, 18, 20)
status.BackgroundTransparency = 0.2
status.BorderSizePixel = 0
status.Size = UDim2.fromOffset(310, 38)
status.Position = UDim2.new(0, 18, 1, -58)
status.Font = Enum.Font.Code
status.TextSize = 18
status.TextColor3 = Color3.fromRGB(235, 245, 220)
status.TextXAlignment = Enum.TextXAlignment.Left
status.Parent = gui

local notice = Instance.new("TextLabel")
notice.BackgroundTransparency = 1
notice.Size = UDim2.fromOffset(340, 32)
notice.Position = UDim2.new(0.5, -170, 0.16, 0)
notice.Font = Enum.Font.Code
notice.TextSize = 18
notice.TextColor3 = Color3.fromRGB(255, 210, 120)
notice.Parent = gui

local buyFrame = Instance.new("Frame")
buyFrame.Name = "BuyMenu"
buyFrame.Size = UDim2.fromOffset(360, 390)
buyFrame.Position = UDim2.fromScale(0.5, 0.5)
buyFrame.AnchorPoint = Vector2.new(0.5, 0.5)
buyFrame.BackgroundColor3 = Color3.fromRGB(16, 23, 26)
buyFrame.BorderSizePixel = 0
buyFrame.Visible = false
buyFrame.Parent = gui
local buyCorner = Instance.new("UICorner")
buyCorner.CornerRadius = UDim.new(0, 10)
buyCorner.Parent = buyFrame

local buyTitle = Instance.new("TextLabel")
buyTitle.BackgroundTransparency = 1
buyTitle.Size = UDim2.new(1, -20, 0, 42)
buyTitle.Position = UDim2.fromOffset(10, 4)
buyTitle.Font = Enum.Font.Code
buyTitle.Text = "TACTICAL STRIKE  /  ARMORY"
buyTitle.TextColor3 = Color3.fromRGB(210, 235, 185)
buyTitle.TextSize = 19
buyTitle.Parent = buyFrame

local creditsLabel = Instance.new("TextLabel")
creditsLabel.BackgroundTransparency = 1
creditsLabel.Size = UDim2.new(1, -20, 0, 26)
creditsLabel.Position = UDim2.fromOffset(10, 42)
creditsLabel.Font = Enum.Font.Code
creditsLabel.TextColor3 = Color3.fromRGB(255, 210, 120)
creditsLabel.TextSize = 16
creditsLabel.Parent = buyFrame

local items = {"pistol", "smg", "rifle", "sniper", "shotgun", "armor"}
for index, item in items do
	local button = Instance.new("TextButton")
	button.Name = item
	button.Size = UDim2.new(1, -24, 0, 43)
	button.Position = UDim2.fromOffset(12, 76 + (index - 1) * 49)
	button.BackgroundColor3 = Color3.fromRGB(39, 54, 57)
	button.BorderSizePixel = 0
	button.Font = Enum.Font.Code
	button.TextSize = 17
	button.TextColor3 = Color3.fromRGB(245, 245, 230)
	local price = item == "armor" and WeaponConfig.ArmorPrice or WeaponConfig.Weapons[item].Price
	button.Text = string.upper(item) .. "     $" .. tostring(price)
	button.Parent = buyFrame
	button.MouseButton1Click:Connect(function()
		weaponAction:FireServer("Buy", item)
	end)
end

local closeButton = Instance.new("TextButton")
closeButton.Size = UDim2.new(1, -24, 0, 34)
closeButton.Position = UDim2.new(0, 12, 1, -42)
closeButton.BackgroundColor3 = Color3.fromRGB(111, 63, 47)
closeButton.BorderSizePixel = 0
closeButton.Font = Enum.Font.Code
closeButton.Text = "CLOSE  [B]"
closeButton.TextColor3 = Color3.new(1, 1, 1)
closeButton.TextSize = 16
closeButton.Parent = buyFrame
closeButton.MouseButton1Click:Connect(function()
	buyOpen = false
	buyFrame.Visible = false
	UserInputService.MouseBehavior = Enum.MouseBehavior.LockCenter
end)

local function updateHud()
	local weapon = player:GetAttribute("TS_Weapon") or "rifle"
	local ammo = player:GetAttribute("TS_Ammo") or 0
	local reserve = player:GetAttribute("TS_Reserve") or 0
	local credits = player:GetAttribute("TS_Credits") or 0
	local armor = player:GetAttribute("TS_Armor") or 0
	status.Text = string.format("  %s   %d / %d    $%d   ARMOR %d", string.upper(weapon), ammo, reserve, credits, armor)
	creditsLabel.Text = "AVAILABLE: $" .. tostring(credits)
end

for _, attribute in {"TS_Weapon", "TS_Ammo", "TS_Reserve", "TS_Credits", "TS_Armor"} do
	player:GetAttributeChangedSignal(attribute):Connect(updateHud)
end
updateHud()

local function setCrouch(enabled: boolean)
	crouching = enabled
	local character = player.Character
	local humanoid = character and character:FindFirstChildOfClass("Humanoid")
	if humanoid then
		humanoid.WalkSpeed = enabled and 9 or baseWalkSpeed
		humanoid.HipHeight = enabled and 0.5 or 2
	end
end

local function shoot()
	if buyOpen or os.clock() < nextShot then return end
	local weaponName = player:GetAttribute("TS_Weapon") or "rifle"
	local weapon = WeaponConfig.Weapons[weaponName]
	if not weapon or (player:GetAttribute("TS_Ammo") or 0) <= 0 then return end
	nextShot = os.clock() + weapon.FireInterval
	local character = player.Character
	local humanoid = character and character:FindFirstChildOfClass("Humanoid")
	local moving = humanoid ~= nil and humanoid.MoveDirection.Magnitude > 0.1
	local airborne = humanoid ~= nil and humanoid.FloorMaterial == Enum.Material.Air
	local spread = crouching and 0.0018 or airborne and 0.035 or moving and 0.022 or 0.008
	local offset = Vector3.new((math.random() - 0.5) * spread, (math.random() - 0.5) * spread, 0)
	local ray = camera:ViewportPointToRay(camera.ViewportSize.X / 2, camera.ViewportSize.Y / 2)
	local direction = (ray.Direction + camera.CFrame:VectorToWorldSpace(offset)).Unit
	local origin = camera.CFrame.Position
	weaponAction:FireServer("Fire", origin, direction)
	recoil = math.min(0.12, recoil + (crouching and 0.018 or airborne and 0.06 or moving and 0.045 or 0.03))
end

UserInputService.InputBegan:Connect(function(input, processed)
	if processed then return end
	if input.UserInputType == Enum.UserInputType.MouseButton1 then
		firing = true
		shoot()
	elseif input.KeyCode == Enum.KeyCode.R then
		weaponAction:FireServer("Reload")
	elseif input.KeyCode == Enum.KeyCode.B then
		buyOpen = not buyOpen
		buyFrame.Visible = buyOpen
		UserInputService.MouseBehavior = buyOpen and Enum.MouseBehavior.Default or Enum.MouseBehavior.LockCenter
	elseif input.KeyCode == Enum.KeyCode.LeftControl then
		setCrouch(true)
	end
end)

UserInputService.InputEnded:Connect(function(input)
	if input.UserInputType == Enum.UserInputType.MouseButton1 then
		firing = false
	elseif input.KeyCode == Enum.KeyCode.LeftControl then
		setCrouch(false)
	end
end)

weaponFeedback.OnClientEvent:Connect(function(kind, origin, direction, hitName)
	if kind == "SHOT" and typeof(origin) == "Vector3" and typeof(direction) == "Vector3" then
		local distance = 55
		local endPosition = origin + direction * distance
		local beam = Instance.new("Part")
		beam.Name = "BulletTracer"
		beam.Anchored = true
		beam.CanCollide = false
		beam.CanQuery = false
		beam.CanTouch = false
		beam.Material = Enum.Material.Neon
		beam.Color = Color3.fromRGB(255, 205, 115)
		local length = (endPosition - origin).Magnitude
		beam.Size = Vector3.new(0.025, 0.025, length)
		beam.CFrame = CFrame.lookAt(origin, endPosition) * CFrame.new(0, 0, -length / 2)
		beam.Parent = workspace
		task.delay(0.09, function() beam:Destroy() end)
		if hitName ~= "" then notice.Text = "HIT: " .. hitName; task.delay(0.65, function() notice.Text = "" end) end
	elseif typeof(kind) == "string" then
		notice.Text = kind
		task.delay(1.5, function() notice.Text = "" end)
	end
end)

RunService.RenderStepped:Connect(function(deltaTime)
	if firing then shoot() end
	recoil = math.max(0, recoil - deltaTime * (crouching and 1.8 or 1.25))
	if recoil > 0 then
		camera.CFrame = camera.CFrame * CFrame.Angles(-recoil * 0.35, 0, 0)
	end
end)

player.CharacterAdded:Connect(function()
	crouching = false
	baseWalkSpeed = 16
end)

UserInputService.MouseBehavior = Enum.MouseBehavior.LockCenter
