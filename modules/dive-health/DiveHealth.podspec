# AI-generated (Claude)
Pod::Spec.new do |s|
  s.name           = 'DiveHealth'
  s.version        = '1.0.0'
  s.summary        = 'Writes dives to Apple Health'
  s.description    = 'Saves each dive of the logbook as an underwater diving workout in HealthKit, with its depth, water temperature, heart rate, site and dive computer, and reads back what it wrote so a sync never writes a dive twice.'
  s.author         = ''
  s.homepage       = 'https://github.com/agrippa1994/subsurface-mobile'
  s.license        = { :type => 'GPL-2.0' }
  s.platforms      = { :ios => '17.0' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'HealthKit', 'CoreLocation'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = 'ios/*.swift'
end
