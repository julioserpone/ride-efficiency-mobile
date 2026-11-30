Pod::Spec.new do |s|
  s.name           = 'ExpoOfferOcr'
  s.version        = '0.1.0'
  s.summary        = 'On-device text recognition for ride offers'
  s.description    = 'Provides local text recognition for ride offer images.'
  s.author         = 'Ride Efficiency'
  s.homepage       = 'https://github.com/julioserpone/ride-efficiency-mobile'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/julioserpone/ride-efficiency-mobile.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
